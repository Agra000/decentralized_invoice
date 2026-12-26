// npm.cmd run node_1

const sha256 = require("sha256");
const currentNodeUrl = process.argv[3];

const ALLOWED_INVOICE_KEYS = new Set([
  "invoiceId",
  "seller",
  "buyer",
  "items",
  "totalPrice",
  "shippingStatus",
]);

const ALLOWED_ITEM_KEYS = new Set(["name", "qty", "price"]);

function Blockchain() {
  this.chain = [];
  this.pendingTransactions = [];

  this.currentNodeUrl = currentNodeUrl;
  this.networkNodes = [];
  this.createNewBlock(100, "0", "0");
}

Blockchain.prototype.createNewBlock = function (
  nonce,
  previousBlockHash,
  hash,
) {
  const newBlock = {
    index: this.chain.length + 1,
    timestamp: Date.now(),
    transactions: this.pendingTransactions,
    nonce: nonce,
    hash: hash,
    previousBlockHash: previousBlockHash,
  };
  this.pendingTransactions = [];
  this.chain.push(newBlock);

  return newBlock;
};

Blockchain.prototype.getLastBlock = function () {
  return this.chain[this.chain.length - 1];
};

Blockchain.prototype.validateInvoicePayload = function (payload) {
  const errors = [];

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return ["Body request harus berupa JSON object."];
  }

  const extraKeys = Object.keys(payload).filter(
    (key) => !ALLOWED_INVOICE_KEYS.has(key),
  );
  if (extraKeys.length > 0) {
    errors.push(`Field tidak dikenali: ${extraKeys.join(", ")}.`);
  }

  if (typeof payload.invoiceId !== "string" || !payload.invoiceId.trim()) {
    errors.push("Field 'invoiceId' wajib diisi (string).");
  }

  if (typeof payload.seller !== "string" || !payload.seller.trim()) {
    errors.push("Field 'seller' wajib diisi (string nama penjual).");
  }

  if (typeof payload.buyer !== "string" || !payload.buyer.trim()) {
    errors.push("Field 'buyer' wajib diisi (string nama pembeli).");
  }

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    errors.push("Field 'items' wajib berupa array dengan minimal 1 item.");
  } else {
    payload.items.forEach((item, idx) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        errors.push(`items[${idx}] harus berupa object.`);
        return;
      }
      const extraItemKeys = Object.keys(item).filter(
        (key) => !ALLOWED_ITEM_KEYS.has(key),
      );
      if (extraItemKeys.length > 0) {
        errors.push(
          `items[${idx}] memiliki field tidak dikenali: ${extraItemKeys.join(", ")}.`,
        );
      }
      if (typeof item.name !== "string" || !item.name.trim()) {
        errors.push(`items[${idx}].name wajib diisi (string).`);
      }
      if (
        typeof item.qty !== "number" ||
        !Number.isFinite(item.qty) ||
        item.qty <= 0
      ) {
        errors.push(`items[${idx}].qty wajib berupa angka > 0.`);
      }
      if (
        typeof item.price !== "number" ||
        !Number.isFinite(item.price) ||
        item.price < 0
      ) {
        errors.push(`items[${idx}].price wajib berupa angka >= 0.`);
      }
    });
  }

  if (
    typeof payload.totalPrice !== "number" ||
    !Number.isFinite(payload.totalPrice) ||
    payload.totalPrice < 0
  ) {
    errors.push("Field 'totalPrice' wajib berupa angka >= 0.");
  }

  if (
    typeof payload.shippingStatus !== "string" ||
    !payload.shippingStatus.trim()
  ) {
    errors.push("Field 'shippingStatus' wajib diisi (string).");
  }

  return errors;
};

Blockchain.prototype.createNewTransaction = function (
  invoiceId,
  seller,
  buyer,
  items,
  totalPrice,
  shippingStatus,
) {
  const normalizedItems = items.map((item) => ({
    name: String(item.name).trim(),
    qty: Number(item.qty),
    price: Number(item.price),
  }));

  const newTransaction = {
    invoiceId: String(invoiceId).trim(),
    seller: String(seller).trim(),
    buyer: String(buyer).trim(),
    items: normalizedItems,
    totalPrice: Number(totalPrice),
    shippingStatus: String(shippingStatus).trim(),
  };
  return newTransaction;
};

Blockchain.prototype.addTransactionToPendingTransactions = function (
  transactionObj,
) {
  this.pendingTransactions.push(transactionObj);
  return this.getLastBlock()["index"] + 1;
};

Blockchain.prototype.hashBlock = function (
  previousBlockHash,
  currentBlockData,
  nonce,
) {
  const dataAsString =
    previousBlockHash + nonce.toString() + JSON.stringify(currentBlockData);
  const hash = sha256(dataAsString);

  return hash;
};

Blockchain.prototype.proofOfWork = function (
  previousBlockHash,
  currentBlockData,
) {
  let nonce = 0;
  let hash = this.hashBlock(previousBlockHash, currentBlockData, nonce);
  while (hash.substring(0, 4) !== "0000") {
    nonce++;
    hash = this.hashBlock(previousBlockHash, currentBlockData, nonce);
  }
  return nonce;
};

Blockchain.prototype.chainIsValid = function (blockchain) {
  let validChain = true;

  for (var i = 1; i < blockchain.length; i++) {
    const currentBlock = blockchain[i];
    const prevBlock = blockchain[i - 1];
    const blockHash = this.hashBlock(
      prevBlock["hash"],
      {
        transactions: currentBlock["transactions"],
        index: currentBlock["index"],
      },
      currentBlock["nonce"],
    );
    if (blockHash.substring(0, 4) !== "0000") validChain = false;
    if (currentBlock["previousBlockHash"] !== prevBlock["hash"])
      validChain = false;
  }

  const genesisBlock = blockchain[0];
  const correctNonce = genesisBlock["nonce"] === 100;
  const correctPreviousBlockHash = genesisBlock["previousBlockHash"] === "0";
  const correctHash = genesisBlock["hash"] === "0";
  const correctTransactions = genesisBlock["transactions"].length === 0;

  if (
    !correctNonce ||
    !correctPreviousBlockHash ||
    !correctHash ||
    !correctTransactions
  )
    validChain = false;

  return validChain;
};

Blockchain.prototype.getBlock = function (blockHash) {
  let correctBlock = null;
  this.chain.forEach((block) => {
    if (block.hash == blockHash) correctBlock = block;
  });
  return correctBlock;
};

Blockchain.prototype.getTransaction = function (invoiceId) {
  let correctTransaction = null;
  let correctBlock = null;
  let isPending = false;
  const targetId = String(invoiceId).trim().toLowerCase();

  this.chain.forEach((block) => {
    block.transactions.forEach((transaction) => {
      if (
        transaction.invoiceId &&
        String(transaction.invoiceId).trim().toLowerCase() === targetId
      ) {
        correctTransaction = transaction;
        correctBlock = block;
      }
    });
  });

  if (!correctTransaction) {
    this.pendingTransactions.forEach((transaction) => {
      if (
        transaction.invoiceId &&
        String(transaction.invoiceId).trim().toLowerCase() === targetId
      ) {
        correctTransaction = transaction;
        isPending = true;
      }
    });
  }

  return {
    transaction: correctTransaction,
    block: correctBlock,
    isPending: isPending,
  };
};

Blockchain.prototype.getAddressData = function (address) {
  const addressTransactions = [];
  const target = String(address).trim().toLowerCase();

  this.chain.forEach((block) => {
    block.transactions.forEach((transaction) => {
      const seller = transaction.seller
        ? String(transaction.seller).trim().toLowerCase()
        : "";
      const buyer = transaction.buyer
        ? String(transaction.buyer).trim().toLowerCase()
        : "";

      if (seller.includes(target) || buyer.includes(target)) {
        addressTransactions.push({
          ...transaction,
          blockIndex: block.index,
          blockHash: block.hash,
          blockTimestamp: block.timestamp,
          status: "Confirmed",
        });
      }
    });
  });

  this.pendingTransactions.forEach((transaction) => {
    const seller = transaction.seller
      ? String(transaction.seller).trim().toLowerCase()
      : "";
    const buyer = transaction.buyer
      ? String(transaction.buyer).trim().toLowerCase()
      : "";

    if (seller.includes(target) || buyer.includes(target)) {
      addressTransactions.push({
        ...transaction,
        blockIndex: null,
        blockHash: null,
        blockTimestamp: null,
        status: "Pending",
      });
    }
  });

  let totalAsSeller = 0;
  let totalAsBuyer = 0;
  addressTransactions.forEach((transaction) => {
    const seller = transaction.seller
      ? String(transaction.seller).trim().toLowerCase()
      : "";
    const buyer = transaction.buyer
      ? String(transaction.buyer).trim().toLowerCase()
      : "";
    const amount = Number(transaction.totalPrice) || 0;

    if (seller.includes(target)) totalAsSeller += amount;
    if (buyer.includes(target)) totalAsBuyer += amount;
  });

  return {
    addressTransactions: addressTransactions,
    totalAsSeller: totalAsSeller,
    totalAsBuyer: totalAsBuyer,
    addressBalance: totalAsSeller - totalAsBuyer,
  };
};

module.exports = Blockchain;
