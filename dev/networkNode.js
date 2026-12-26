const express = require("express");
const path = require("path");
const app = express();
const bodyParser = require("body-parser");
const Blockchain = require("./blockchain");
const port = process.argv[2] || 3001;
const rp = require("request-promise");

const bitcoin = new Blockchain();

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "interface")));

app.get("/", function (req, res) {
  res.sendFile("/interface/index.html", { root: __dirname });
});

app.get("/blockchain", function (req, res) {
  res.send(bitcoin);
});

app.post("/transaction", function (req, res) {
  const errors = bitcoin.validateInvoicePayload(req.body);
  if (errors.length > 0) {
    return res.status(400).json({
      note: "Invalid invoice payload.",
      errors: errors,
    });
  }

  const newTransaction = bitcoin.createNewTransaction(
    req.body.invoiceId,
    req.body.seller,
    req.body.buyer,
    req.body.items,
    req.body.totalPrice,
    req.body.shippingStatus,
  );
  const blockIndex =
    bitcoin.addTransactionToPendingTransactions(newTransaction);
  res.status(201).json({
    note: `Invoice will be added in block ${blockIndex}.`,
    blockIndex: blockIndex,
    invoice: newTransaction,
  });
});

app.post("/transaction/broadcast", function (req, res) {
  const errors = bitcoin.validateInvoicePayload(req.body);
  if (errors.length > 0) {
    return res.status(400).json({
      note: "Invalid invoice payload.",
      errors: errors,
    });
  }

  const newTransaction = bitcoin.createNewTransaction(
    req.body.invoiceId,
    req.body.seller,
    req.body.buyer,
    req.body.items,
    req.body.totalPrice,
    req.body.shippingStatus,
  );
  const blockIndex =
    bitcoin.addTransactionToPendingTransactions(newTransaction);

  const requestPromises = [];
  bitcoin.networkNodes.forEach((networkNodeUrl) => {
    const requestOptions = {
      uri: networkNodeUrl + "/transaction",
      method: "POST",
      body: newTransaction,
      json: true,
    };
    requestPromises.push(rp(requestOptions));
  });

  Promise.all(requestPromises)
    .then(() => {
      res.status(201).json({
        note: "Invoice created and broadcast successfully.",
        blockIndex: blockIndex,
        invoice: newTransaction,
      });
    })
    .catch((err) => {
      res.status(502).json({
        note: "Invoice saved locally, but failed broadcasting to some peers.",
        invoice: newTransaction,
        error: err.message,
      });
    });
});

app.get("/mine", function (req, res) {
  if (bitcoin.pendingTransactions.length === 0) {
    return res.status(200).json({
      message: "There are no pending transaction yet !",
    });
  }

  const lastBlock = bitcoin.getLastBlock();
  const previousBlockHash = lastBlock["hash"];
  const currentBlockData = {
    transactions: bitcoin.pendingTransactions,
    index: lastBlock["index"] + 1,
  };
  const nonce = bitcoin.proofOfWork(previousBlockHash, currentBlockData);
  const blockHash = bitcoin.hashBlock(
    previousBlockHash,
    currentBlockData,
    nonce,
  );
  const newBlock = bitcoin.createNewBlock(nonce, previousBlockHash, blockHash);

  const requestPromises = [];
  bitcoin.networkNodes.forEach((networkNodeUrl) => {
    const requestOptions = {
      uri: networkNodeUrl + "/receive-new-block",
      method: "POST",
      body: { newBlock: newBlock },
      json: true,
    };

    requestPromises.push(rp(requestOptions));
  });

  Promise.all(requestPromises)
    .then(() => {
      res.json({
        note: "New Block mined successfully.",
        block: newBlock,
      });
    })
    .catch((err) => {
      res.status(502).json({
        note: "New Block mined locally, but failed broadcasting to some peers.",
        block: newBlock,
        error: err.message,
      });
    });
});

app.post("/receive-new-block", function (req, res) {
  const newBlock = req.body.newBlock;
  const lastBlock = bitcoin.getLastBlock();
  const correctHash = lastBlock.hash == newBlock.previousBlockHash;
  const correctIndex = lastBlock["index"] + 1 == newBlock["index"];

  if (correctHash && correctIndex) {
    bitcoin.chain.push(newBlock);
    bitcoin.pendingTransactions = [];
    res.json({
      note: "New block received and accepted.",
      newBlock: newBlock,
    });
  } else {
    res.json({
      note: "New block rejected.",
      newBlock: newBlock,
    });
  }
});

// register a node and broadcast it to the network
app.post("/register-and-broadcast-node", function (req, res) {
  const newNodeUrl = req.body.newNodeUrl;
  if (!newNodeUrl || typeof newNodeUrl !== "string") {
    return res.status(400).json({ note: "Field 'newNodeUrl' is required." });
  }
  if (
    bitcoin.networkNodes.indexOf(newNodeUrl) == -1 &&
    bitcoin.currentNodeUrl !== newNodeUrl
  ) {
    bitcoin.networkNodes.push(newNodeUrl);
  }

  const regNodesPromises = [];
  bitcoin.networkNodes.forEach((networkNodeUrl) => {
    const requestOptions = {
      uri: networkNodeUrl + "/register-node",
      method: "POST",
      body: { newNodeUrl: newNodeUrl },
      json: true,
    };
    regNodesPromises.push(rp(requestOptions));
  });

  Promise.all(regNodesPromises)
    .then(() => {
      const bulkRegisterOptions = {
        uri: newNodeUrl + "/register-nodes-bulk",
        method: "POST",
        body: {
          allNetworkNodes: [...bitcoin.networkNodes, bitcoin.currentNodeUrl],
        },
        json: true,
      };
      return rp(bulkRegisterOptions);
    })
    .then(() => {
      res.json({ note: "New node registered with network successfully." });
    })
    .catch((err) => {
      res.status(502).json({
        note: "Failed to register node across network.",
        error: err.message,
      });
    });
});

// register a node with the network
app.post("/register-node", function (req, res) {
  const newNodeUrl = req.body.newNodeUrl;
  const nodeNotAlreadyPresent = bitcoin.networkNodes.indexOf(newNodeUrl) == -1;
  const notCurrentNode = bitcoin.currentNodeUrl !== newNodeUrl;
  if (nodeNotAlreadyPresent && notCurrentNode)
    bitcoin.networkNodes.push(newNodeUrl);
  res.json({ note: "New node registered successfully with node." });
});

// register nodes at once
app.post("/register-nodes-bulk", function (req, res) {
  const allNetworkNodes = req.body.allNetworkNodes || [];
  allNetworkNodes.forEach((networkNodeUrl) => {
    const nodeNotAlreadyPresent =
      bitcoin.networkNodes.indexOf(networkNodeUrl) == -1;
    const notCurrentNode = bitcoin.currentNodeUrl !== networkNodeUrl;
    if (nodeNotAlreadyPresent && notCurrentNode)
      bitcoin.networkNodes.push(networkNodeUrl);
  });
  res.json({ note: "Bulk registration successful." });
});

app.get("/consensus", function (req, res) {
  const requestPromises = [];
  bitcoin.networkNodes.forEach((networkNodeUrl) => {
    const requestOptions = {
      uri: networkNodeUrl + "/blockchain",
      method: "GET",
      json: true,
    };
    requestPromises.push(rp(requestOptions));
  });

  Promise.all(requestPromises)
    .then((blockchains) => {
      const currentChainLength = bitcoin.chain.length;
      let maxChainLength = currentChainLength;
      let newLongestChain = null;
      let newPendingTransactions = null;

      blockchains.forEach((blockchain) => {
        if (blockchain.chain.length > maxChainLength) {
          maxChainLength = blockchain.chain.length;
          newLongestChain = blockchain.chain;
          newPendingTransactions = blockchain.pendingTransactions;
        }
      });

      if (
        !newLongestChain ||
        (newLongestChain && !bitcoin.chainIsValid(newLongestChain))
      ) {
        res.json({
          note: "Current chain has not been replaced.",
          chain: bitcoin.chain,
        });
      } else if (newLongestChain && bitcoin.chainIsValid(newLongestChain)) {
        bitcoin.chain = newLongestChain;
        bitcoin.pendingTransactions = newPendingTransactions;
        res.json({
          note: "This chain has been replaced.",
          chain: bitcoin.chain,
        });
      }
    })
    .catch((err) => {
      res.status(502).json({
        note: "Consensus check failed.",
        error: err.message,
      });
    });
});

app.get("/block/:blockHash", function (req, res) {
  const blockHash = req.params.blockHash;
  const correctBlock = bitcoin.getBlock(blockHash);
  res.json({
    block: correctBlock,
  });
});

app.get("/transaction/:invoiceId", function (req, res) {
  const invoiceId = req.params.invoiceId;
  const transactionData = bitcoin.getTransaction(invoiceId);
  res.json({
    transaction: transactionData.transaction,
    block: transactionData.block,
    isPending: transactionData.isPending,
  });
});

app.get("/address/:address", function (req, res) {
  const address = req.params.address;
  const addressData = bitcoin.getAddressData(address);
  res.json({
    addressData: addressData,
  });
});

app.get("/interface", function (req, res) {
  res.sendFile("/interface/index.html", { root: __dirname });
});

app.get("/block-explorer", function (req, res) {
  res.sendFile("/interface/index.html", { root: __dirname });
});

app.listen(port, function () {
  console.log(`Listening on port ${port}...`);
});
