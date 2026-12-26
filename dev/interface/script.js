let blockchainState = {
  chain: [],
  pendingTransactions: [],
  currentNodeUrl: "",
  networkNodes: [],
};
let allInvoicesCache = [];

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatRupiah(value) {
  const num = Number(value) || 0;
  return "Rp " + num.toLocaleString("id-ID");
}

function formatTimestamp(ts) {
  if (!ts) return "-";
  const date = new Date(ts);
  return date.toLocaleString("id-ID", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function shortHash(hash) {
  if (!hash) return "-";
  if (hash.length <= 18) return hash;
  return hash.slice(0, 10) + "..." + hash.slice(-8);
}

function shippingBadgeClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "delivered") return "badge-status-delivered";
  if (s === "shipped") return "badge-status-shipped";
  if (s === "processing") return "badge-status-processing";
  if (s === "cancelled") return "badge-status-cancelled";
  return "badge-status-created";
}

function showAlert(elId, type, message) {
  const el = document.getElementById(elId);
  el.className = `alert show alert-${type}`;
  el.textContent = message;
  if (elId === "globalAlert") {
    clearTimeout(el._timer);
    el._timer = setTimeout(() => {
      el.classList.remove("show");
    }, 5000);
  }
}

function hideAlert(elId) {
  const el = document.getElementById(elId);
  el.className = "alert";
  el.textContent = "";
}

function switchTab(tabName) {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${tabName}`);
  });
}

async function loadBlockchain() {
  try {
    const res = await fetch("/blockchain");
    if (!res.ok) throw new Error("Gagal memuat /blockchain");
    blockchainState = await res.json();
    rebuildAllInvoicesCache();
    renderHeaderAndStats();
    renderLedger();
    renderBlocks();
  } catch (err) {
    showAlert("globalAlert", "error", "Gagal memuat data node: " + err.message);
  }
}

function rebuildAllInvoicesCache() {
  const list = [];

  (blockchainState.pendingTransactions || []).forEach((tx, idx) => {
    list.push({
      ...tx,
      _chainStatus: "Pending",
      _blockIndex: null,
      _blockHash: null,
      _blockTimestamp: null,
      _uid: `pending-${idx}`,
    });
  });

  const chain = blockchainState.chain || [];
  for (let i = chain.length - 1; i >= 0; i--) {
    const block = chain[i];
    const txs = block.transactions || [];
    for (let j = txs.length - 1; j >= 0; j--) {
      list.push({
        ...txs[j],
        _chainStatus: "Confirmed",
        _blockIndex: block.index,
        _blockHash: block.hash,
        _blockTimestamp: block.timestamp,
        _uid: `block-${block.index}-${j}`,
      });
    }
  }

  allInvoicesCache = list;
}

function renderHeaderAndStats() {
  const chain = blockchainState.chain || [];
  const pending = blockchainState.pendingTransactions || [];
  let confirmedCount = 0;
  let totalVolume = 0;

  chain.forEach((b) => {
    (b.transactions || []).forEach((tx) => {
      confirmedCount++;
      totalVolume += Number(tx.totalPrice) || 0;
    });
  });
  pending.forEach((tx) => {
    totalVolume += Number(tx.totalPrice) || 0;
  });

  const peersCount = (blockchainState.networkNodes || []).length;
  document.getElementById("nodeUrlBadge").textContent =
    `${blockchainState.currentNodeUrl || window.location.origin} (${peersCount} peer)`;
  document.getElementById("pendingCountHeader").textContent = pending.length;
  const hasPending = pending.length > 0;
  document.getElementById("btnMineHeader").disabled = !hasPending;
  document.getElementById("btnMineLedger").disabled = !hasPending;
  document.getElementById("statBlocks").textContent = chain.length;
  document.getElementById("statConfirmed").textContent = confirmedCount;
  document.getElementById("statPending").textContent = pending.length;
  document.getElementById("statVolume").textContent = formatRupiah(totalVolume);
}

function renderLedger() {
  const tbody = document.getElementById("ledgerTableBody");
  const query = document.getElementById("ledgerQuickSearch").value.trim().toLowerCase();
  const chainFilter = document.getElementById("ledgerChainFilter").value;
  const shippingFilter = document.getElementById("ledgerShippingFilter").value;

  const filtered = allInvoicesCache.filter((inv) => {
    if (chainFilter === "confirmed" && inv._chainStatus !== "Confirmed") return false;
    if (chainFilter === "pending" && inv._chainStatus !== "Pending") return false;
    if (
      shippingFilter !== "all" &&
      String(inv.shippingStatus || "").toLowerCase() !== shippingFilter.toLowerCase()
    ) {
      return false;
    }
    if (query) {
      const hay = `${inv.invoiceId || ""} ${inv.seller || ""} ${inv.buyer || ""}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" class="empty-state">
          Belum ada invoice yang cocok. Klik <strong>+ Tambah Invoice Baru</strong> untuk membuat invoice pertama.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((inv) => {
      const itemCount = Array.isArray(inv.items) ? inv.items.length : 0;
      const chainBadge =
        inv._chainStatus === "Confirmed"
          ? `<button class="link-btn" onclick="quickSearch('block', '${escapeHtml(inv._blockHash)}')">
               <span class="badge badge-confirmed">Block #${inv._blockIndex}</span>
             </button>`
          : `<span class="badge badge-pending">Pending</span>`;

      return `
        <tr>
          <td class="mono">
            <button class="link-btn" onclick="quickSearch('invoice', '${escapeHtml(inv.invoiceId)}')">
              ${escapeHtml(inv.invoiceId)}
            </button>
          </td>
          <td>
            <button class="link-btn" onclick="quickSearch('party', '${escapeHtml(inv.seller)}')">
              ${escapeHtml(inv.seller)}
            </button>
          </td>
          <td>
            <button class="link-btn" onclick="quickSearch('party', '${escapeHtml(inv.buyer)}')">
              ${escapeHtml(inv.buyer)}
            </button>
          </td>
          <td>${itemCount} item</td>
          <td class="mono" style="font-weight: 700;">${formatRupiah(inv.totalPrice)}</td>
          <td>
            <span class="badge ${shippingBadgeClass(inv.shippingStatus)}">
              ${escapeHtml(inv.shippingStatus || "-")}
            </span>
          </td>
          <td>${chainBadge}</td>
          <td>
            <button class="btn btn-outline btn-sm" onclick="openDetailModal('${escapeHtml(inv._uid)}')">
              Detail
            </button>
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderBlocks() {
  const tbody = document.getElementById("blocksTableBody");
  const chain = [...(blockchainState.chain || [])].reverse();

  if (chain.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Belum ada block.</td></tr>`;
    return;
  }

  tbody.innerHTML = chain
    .map((block) => {
      const txCount = (block.transactions || []).length;
      return `
        <tr>
          <td><strong>#${block.index}</strong> ${block.index === 1 ? '<span class="badge badge-status-created">Genesis</span>' : ""}</td>
          <td>${formatTimestamp(block.timestamp)}</td>
          <td>${txCount} invoice</td>
          <td class="mono">${block.nonce}</td>
          <td class="mono">
            <button class="link-btn" title="${escapeHtml(block.hash)}" onclick="quickSearch('block', '${escapeHtml(block.hash)}')">
              ${escapeHtml(shortHash(block.hash))}
            </button>
          </td>
          <td class="mono" title="${escapeHtml(block.previousBlockHash)}">${escapeHtml(shortHash(block.previousBlockHash))}</td>
        </tr>
      `;
    })
    .join("");
}

// --- CREATE INVOICE FORM ---
function generateInvoiceId() {
  const year = new Date().getFullYear();
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  document.getElementById("inputInvoiceId").value = `INV-${year}-${rand}`;
  updateJsonPreview();
}

function addItemRow(name = "", qty = 1, price = 0) {
  const container = document.getElementById("itemsContainer");
  const row = document.createElement("div");
  row.className = "item-row item-entry";
  row.innerHTML = `
    <input type="text" class="item-name" placeholder="Nama barang / jasa" value="${escapeHtml(name)}" required oninput="recalcTotals()" />
    <input type="number" class="item-qty" min="1" step="1" value="${Number(qty) || 1}" required oninput="recalcTotals()" />
    <input type="number" class="item-price" min="0" step="1" value="${Number(price) || 0}" required oninput="recalcTotals()" />
    <div class="item-subtotal">Rp 0</div>
    <button type="button" class="btn btn-danger-soft btn-sm" onclick="removeItemRow(this)">Hapus</button>
  `;
  container.appendChild(row);
  recalcTotals();
}

function removeItemRow(btn) {
  const container = document.getElementById("itemsContainer");
  if (container.querySelectorAll(".item-entry").length <= 1) {
    showAlert("formAlert", "error", "Minimal harus ada 1 item di dalam invoice.");
    return;
  }
  btn.closest(".item-entry").remove();
  recalcTotals();
}

function buildInvoicePayloadFromForm() {
  const rows = document.querySelectorAll("#itemsContainer .item-entry");
  const items = [];
  let totalPrice = 0;

  rows.forEach((row) => {
    const name = row.querySelector(".item-name").value.trim();
    const qty = Number(row.querySelector(".item-qty").value) || 0;
    const price = Number(row.querySelector(".item-price").value) || 0;
    const sub = qty * price;
    totalPrice += sub;
    items.push({ name, qty, price });
  });

  return {
    invoiceId: document.getElementById("inputInvoiceId").value.trim(),
    seller: document.getElementById("inputSeller").value.trim(),
    buyer: document.getElementById("inputBuyer").value.trim(),
    items,
    totalPrice,
    shippingStatus: document.getElementById("inputShippingStatus").value,
  };
}

function recalcTotals() {
  const rows = document.querySelectorAll("#itemsContainer .item-entry");
  let grandTotal = 0;

  rows.forEach((row) => {
    const qty = Number(row.querySelector(".item-qty").value) || 0;
    const price = Number(row.querySelector(".item-price").value) || 0;
    const sub = qty * price;
    grandTotal += sub;
    row.querySelector(".item-subtotal").textContent = formatRupiah(sub);
  });

  document.getElementById("computedTotalDisplay").textContent = formatRupiah(grandTotal);
  updateJsonPreview();
}

function updateJsonPreview() {
  const payload = buildInvoicePayloadFromForm();
  document.getElementById("jsonPreview").textContent = JSON.stringify(payload, null, 2);
}

function fillSampleInvoice() {
  hideAlert("formAlert");
  document.getElementById("inputInvoiceId").value = "INV-2026-X99";
  document.getElementById("inputSeller").value = "PT Semen Nusantara";
  document.getElementById("inputBuyer").value = "CV Bangun Jaya";
  document.getElementById("inputShippingStatus").value = "Created";
  document.getElementById("itemsContainer").innerHTML = "";
  addItemRow("Semen Gresik 50kg", 100, 65000);
  addItemRow("Besi Beton 12mm", 50, 95000);
}

function resetInvoiceForm() {
  hideAlert("formAlert");
  document.getElementById("invoiceForm").reset();
  document.getElementById("itemsContainer").innerHTML = "";
  generateInvoiceId();
  addItemRow("", 1, 0);
}

async function handleSubmitInvoice(event, shouldMine) {
  if (event) event.preventDefault();
  hideAlert("formAlert");

  const payload = buildInvoicePayloadFromForm();
  const btn1 = document.getElementById("btnSubmitBroadcast");
  const btn2 = document.getElementById("btnSubmitAndMine");
  btn1.disabled = true;
  btn2.disabled = true;

  try {
    const res = await fetch("/transaction/broadcast", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok) {
      const msg = data.errors ? data.errors.join(" ") : data.note || "Gagal menyimpan invoice.";
      showAlert("formAlert", "error", msg);
      return;
    }

    if (shouldMine) {
      const mineRes = await fetch("/mine");
      const mineData = await mineRes.json();
      if (!mineRes.ok) {
        showAlert("formAlert", "error", mineData.message || mineData.note || "Invoice tersimpan, tapi mining gagal.");
      } else if (!mineData.block) {
        showAlert("formAlert", "info", mineData.message || mineData.note || "There are no pending transaction yet !");
        await loadBlockchain();
      } else {
        showAlert(
          "globalAlert",
          "success",
          `Invoice ${payload.invoiceId} berhasil dibuat dan langsung tercatat di Block #${mineData.block.index}!`
        );
        resetInvoiceForm();
        await loadBlockchain();
        switchTab("ledger");
        return;
      }
    } else {
      showAlert(
        "globalAlert",
        "success",
        `Invoice ${payload.invoiceId} masuk antrean Pending (siap masuk Block #${data.blockIndex}). Klik "Mine Block" untuk mencatat permanen.`
      );
      resetInvoiceForm();
      await loadBlockchain();
      switchTab("ledger");
    }
  } catch (err) {
    showAlert("formAlert", "error", "Terjadi kesalahan jaringan: " + err.message);
  } finally {
    btn1.disabled = false;
    btn2.disabled = false;
  }
}

// --- MINING & CONSENSUS ---
async function minePendingBlock() {
  const btnHeader = document.getElementById("btnMineHeader");
  const btnLedger = document.getElementById("btnMineLedger");
  btnHeader.disabled = true;
  btnLedger.disabled = true;

  try {
    const res = await fetch("/mine");
    const data = await res.json();
    if (!res.ok) {
      showAlert("globalAlert", "error", data.message || data.note || "Mining gagal.");
    } else if (!data.block) {
      showAlert(
        "globalAlert",
        "info",
        data.message || data.note || "There are no pending transaction yet !"
      );
    } else {
      const count = (data.block && data.block.transactions ? data.block.transactions.length : 0);
      showAlert(
        "globalAlert",
        "success",
        `Block #${data.block.index} berhasil di-mine (${count} invoice dikonfirmasi). Hash: ${shortHash(data.block.hash)}`
      );
    }
    await loadBlockchain();
  } catch (err) {
    showAlert("globalAlert", "error", "Gagal mining block: " + err.message);
  } finally {
    const hasPending =
      blockchainState &&
      Array.isArray(blockchainState.pendingTransactions) &&
      blockchainState.pendingTransactions.length > 0;
    btnHeader.disabled = !hasPending;
    btnLedger.disabled = !hasPending;
  }
}

async function syncConsensus() {
  try {
    const res = await fetch("/consensus");
    const data = await res.json();
    if (!res.ok) {
      showAlert("globalAlert", "error", data.note || "Consensus gagal.");
    } else {
      showAlert("globalAlert", "info", data.note || "Consensus selesai.");
    }
    await loadBlockchain();
  } catch (err) {
    showAlert("globalAlert", "error", "Gagal sync consensus: " + err.message);
  }
}

// --- BLOCK & INVOICE EXPLORER ---
function quickSearch(type, value) {
  switchTab("explorer");
  document.getElementById("explorerSearchType").value = type;
  document.getElementById("explorerSearchInput").value = value;
  runExplorerSearch(type, value);
}

function handleExplorerSearch(event) {
  event.preventDefault();
  const type = document.getElementById("explorerSearchType").value;
  const value = document.getElementById("explorerSearchInput").value.trim();
  if (!value) return;
  runExplorerSearch(type, value);
}

function renderInvoiceDetailHtml(tx, block, isPending) {
  const itemsRows = (tx.items || [])
    .map(
      (item, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(item.name)}</td>
        <td class="mono">${item.qty}</td>
        <td class="mono">${formatRupiah(item.price)}</td>
        <td class="mono" style="font-weight: 700;">${formatRupiah((Number(item.qty) || 0) * (Number(item.price) || 0))}</td>
      </tr>
    `
    )
    .join("");

  const blockInfoHtml = block
    ? `
      <div class="kv-box">
        <div class="kv-label">Status Blockchain</div>
        <div class="kv-val"><span class="badge badge-confirmed">Confirmed - Block #${block.index}</span></div>
      </div>
      <div class="kv-box">
        <div class="kv-label">Block Hash</div>
        <div class="kv-val mono">
          <button class="link-btn" onclick="closeDetailModal(); quickSearch('block', '${escapeHtml(block.hash)}')">
            ${escapeHtml(block.hash)}
          </button>
        </div>
      </div>
      <div class="kv-box">
        <div class="kv-label">Waktu Block Di-mine</div>
        <div class="kv-val">${formatTimestamp(block.timestamp)}</div>
      </div>
    `
    : `
      <div class="kv-box">
        <div class="kv-label">Status Blockchain</div>
        <div class="kv-val"><span class="badge badge-pending">${isPending ? "Pending (Menunggu di-Mine)" : "Pending"}</span></div>
      </div>
    `;

  const cleanInvoice = {
    invoiceId: tx.invoiceId,
    seller: tx.seller,
    buyer: tx.buyer,
    items: tx.items,
    totalPrice: tx.totalPrice,
    shippingStatus: tx.shippingStatus,
  };

  return `
    <div class="kv-grid">
      <div class="kv-box">
        <div class="kv-label">Invoice ID</div>
        <div class="kv-val mono">${escapeHtml(tx.invoiceId)}</div>
      </div>
      <div class="kv-box">
        <div class="kv-label">Seller</div>
        <div class="kv-val">
          <button class="link-btn" onclick="closeDetailModal(); quickSearch('party', '${escapeHtml(tx.seller)}')">
            ${escapeHtml(tx.seller)}
          </button>
        </div>
      </div>
      <div class="kv-box">
        <div class="kv-label">Buyer</div>
        <div class="kv-val">
          <button class="link-btn" onclick="closeDetailModal(); quickSearch('party', '${escapeHtml(tx.buyer)}')">
            ${escapeHtml(tx.buyer)}
          </button>
        </div>
      </div>
      <div class="kv-box">
        <div class="kv-label">Shipping Status</div>
        <div class="kv-val">
          <span class="badge ${shippingBadgeClass(tx.shippingStatus)}">${escapeHtml(tx.shippingStatus)}</span>
        </div>
      </div>
      <div class="kv-box">
        <div class="kv-label">Total Price</div>
        <div class="kv-val" style="color: var(--primary); font-size: 16px;">${formatRupiah(tx.totalPrice)}</div>
      </div>
      ${blockInfoHtml}
    </div>

    <h4 style="margin: 14px 0 8px; font-size: 14px;">Rincian Items</h4>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Nama Item</th>
            <th>Qty</th>
            <th>Harga Satuan</th>
            <th>Subtotal</th>
          </tr>
        </thead>
        <tbody>${itemsRows || '<tr><td colspan="5" class="empty-state">Tidak ada item</td></tr>'}</tbody>
      </table>
    </div>

    <details style="margin-top: 14px;">
      <summary>Lihat Raw JSON Invoice</summary>
      <pre class="json-box">${escapeHtml(JSON.stringify(cleanInvoice, null, 2))}</pre>
    </details>
  `;
}

async function runExplorerSearch(type, value) {
  const resultEl = document.getElementById("explorerResult");
  resultEl.innerHTML = `<div class="empty-state">Mencari data...</div>`;

  try {
    if (type === "invoice") {
      const res = await fetch(`/transaction/${encodeURIComponent(value)}`);
      const data = await res.json();
      if (!data.transaction) {
        resultEl.innerHTML = `<div class="empty-state">Invoice dengan ID <strong>${escapeHtml(value)}</strong> tidak ditemukan.</div>`;
        return;
      }
      resultEl.innerHTML = renderInvoiceDetailHtml(data.transaction, data.block, data.isPending);
    } else if (type === "party") {
      const res = await fetch(`/address/${encodeURIComponent(value)}`);
      const data = await res.json();
      const addr = data.addressData;
      if (!addr || !addr.addressTransactions || addr.addressTransactions.length === 0) {
        resultEl.innerHTML = `<div class="empty-state">Tidak ditemukan invoice untuk Seller/Buyer <strong>${escapeHtml(value)}</strong>.</div>`;
        return;
      }

      const rows = addr.addressTransactions
        .map(
          (tx) => `
          <tr>
            <td class="mono">
              <button class="link-btn" onclick="quickSearch('invoice', '${escapeHtml(tx.invoiceId)}')">
                ${escapeHtml(tx.invoiceId)}
              </button>
            </td>
            <td>${escapeHtml(tx.seller)}</td>
            <td>${escapeHtml(tx.buyer)}</td>
            <td class="mono" style="font-weight: 700;">${formatRupiah(tx.totalPrice)}</td>
            <td><span class="badge ${shippingBadgeClass(tx.shippingStatus)}">${escapeHtml(tx.shippingStatus)}</span></td>
            <td>
              ${
                tx.status === "Confirmed"
                  ? `<span class="badge badge-confirmed">Block #${tx.blockIndex}</span>`
                  : `<span class="badge badge-pending">Pending</span>`
              }
            </td>
          </tr>
        `
        )
        .join("");

      resultEl.innerHTML = `
        <div class="kv-grid">
          <div class="kv-box">
            <div class="kv-label">Kata Kunci Nama</div>
            <div class="kv-val">${escapeHtml(value)}</div>
          </div>
          <div class="kv-box">
            <div class="kv-label">Jumlah Invoice Terkait</div>
            <div class="kv-val">${addr.addressTransactions.length} invoice</div>
          </div>
          <div class="kv-box">
            <div class="kv-label">Total Sebagai Seller</div>
            <div class="kv-val" style="color: var(--success);">${formatRupiah(addr.totalAsSeller)}</div>
          </div>
          <div class="kv-box">
            <div class="kv-label">Total Sebagai Buyer</div>
            <div class="kv-val" style="color: var(--primary);">${formatRupiah(addr.totalAsBuyer)}</div>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Invoice ID</th>
                <th>Seller</th>
                <th>Buyer</th>
                <th>Total Price</th>
                <th>Shipping Status</th>
                <th>Blockchain</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    } else if (type === "block") {
      const res = await fetch(`/block/${encodeURIComponent(value)}`);
      const data = await res.json();
      const block = data.block;
      if (!block) {
        resultEl.innerHTML = `<div class="empty-state">Block dengan hash <span class="mono">${escapeHtml(value)}</span> tidak ditemukan.</div>`;
        return;
      }

      const txs = block.transactions || [];
      const txRows = txs
        .map(
          (tx) => `
          <tr>
            <td class="mono">
              <button class="link-btn" onclick="quickSearch('invoice', '${escapeHtml(tx.invoiceId)}')">
                ${escapeHtml(tx.invoiceId)}
              </button>
            </td>
            <td>${escapeHtml(tx.seller)}</td>
            <td>${escapeHtml(tx.buyer)}</td>
            <td class="mono" style="font-weight: 700;">${formatRupiah(tx.totalPrice)}</td>
            <td><span class="badge ${shippingBadgeClass(tx.shippingStatus)}">${escapeHtml(tx.shippingStatus)}</span></td>
          </tr>
        `
        )
        .join("");

      resultEl.innerHTML = `
        <div class="kv-grid">
          <div class="kv-box">
            <div class="kv-label">Block Index</div>
            <div class="kv-val">#${block.index}</div>
          </div>
          <div class="kv-box">
            <div class="kv-label">Timestamp</div>
            <div class="kv-val">${formatTimestamp(block.timestamp)}</div>
          </div>
          <div class="kv-box">
            <div class="kv-label">Nonce</div>
            <div class="kv-val mono">${block.nonce}</div>
          </div>
          <div class="kv-box">
            <div class="kv-label">Jumlah Invoice</div>
            <div class="kv-val">${txs.length}</div>
          </div>
          <div class="kv-box">
            <div class="kv-label">Block Hash</div>
            <div class="kv-val mono">${escapeHtml(block.hash)}</div>
          </div>
          <div class="kv-box">
            <div class="kv-label">Previous Block Hash</div>
            <div class="kv-val mono">${escapeHtml(block.previousBlockHash)}</div>
          </div>
        </div>

        <h4 style="margin: 14px 0 8px; font-size: 14px;">Daftar Invoice di Block #${block.index}</h4>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Invoice ID</th>
                <th>Seller</th>
                <th>Buyer</th>
                <th>Total Price</th>
                <th>Shipping Status</th>
              </tr>
            </thead>
            <tbody>${txRows || '<tr><td colspan="5" class="empty-state">Block ini tidak berisi invoice (misal Genesis Block).</td></tr>'}</tbody>
          </table>
        </div>
      `;
    }
  } catch (err) {
    resultEl.innerHTML = `<div class="empty-state">Terjadi error saat mencari: ${escapeHtml(err.message)}</div>`;
  }
}

// --- DETAIL MODAL ---
function openDetailModal(uid) {
  const inv = allInvoicesCache.find((x) => x._uid === uid);
  if (!inv) return;

  const block =
    inv._chainStatus === "Confirmed"
      ? (blockchainState.chain || []).find((b) => b.index === inv._blockIndex)
      : null;

  document.getElementById("modalTitle").textContent = `Invoice ${inv.invoiceId}`;
  document.getElementById("modalSubtitle").textContent = `${inv.seller} -> ${inv.buyer}`;
  document.getElementById("modalBody").innerHTML = renderInvoiceDetailHtml(
    inv,
    block,
    inv._chainStatus === "Pending"
  );
  document.getElementById("detailModal").classList.add("open");
}

function closeDetailModal() {
  document.getElementById("detailModal").classList.remove("open");
}

// --- INIT ---
document.addEventListener("DOMContentLoaded", () => {
  resetInvoiceForm();
  loadBlockchain();
});
