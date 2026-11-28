/* IT Inventory - static demo.
 *
 * Every page loads data/demo-data.js (made-up sample data) and this file. Nothing is saved or sent anywhere:
 * forms are validated with the same rules as the real app, then show what the real app would have done.
 * Pure functions (no DOM) are exported for the Node tests in tests/.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Demo = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var RECEIVED = "Stock Received";
  var ISSUED = "Stock Issued";
  var NAV = [
    ["home", "index.html", "Home"],
    ["inventory", "inventory.html", "Inventory"],
    ["receive", "receive.html", "Receive"],
    ["issue", "issue.html", "Issue"],
    ["bulk", "bulk.html", "Bulk upload"],
    ["transactions", "transactions.html", "Transactions"],
    ["admin", "admin.html", "Admin"]
  ];
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  // ---------- helpers ----------

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function fmtDate(iso) {
    var d = String(iso || "");
    if (d.length < 10) return d;
    return d.slice(8, 10) + " " + MONTHS[parseInt(d.slice(5, 7), 10) - 1] + " " + d.slice(0, 4);
  }

  function fmtDateTime(iso) {
    var d = String(iso || "");
    return d.length >= 16 ? fmtDate(d) + " " + d.slice(11, 16) : fmtDate(d);
  }

  function lower(s) { return String(s == null ? "" : s).trim().toLowerCase(); }

  function itemUrl(itemNo) { return "item.html?id=" + encodeURIComponent(itemNo); }

  function isLow(item) { return item.reorder_level > 0 && item.quantity_in_stock <= item.reorder_level; }

  function findItem(data, itemNo) {
    var key = lower(itemNo);
    if (!key) return null;
    for (var i = 0; i < data.items.length; i++) {
      if (lower(data.items[i].item_no) === key) return data.items[i];
    }
    return null;
  }

  function matchChoice(choices, value) {
    var key = lower(value);
    for (var i = 0; i < choices.length; i++) if (lower(choices[i]) === key) return choices[i];
    return null;
  }

  function options(values, selected, blankLabel) {
    var html = blankLabel != null ? '<option value="">' + esc(blankLabel) + "</option>" : "";
    values.forEach(function (v) {
      html += "<option" + (v === selected ? " selected" : "") + ">" + esc(v) + "</option>";
    });
    return html;
  }

  function newestFirst(transactions) {
    return transactions.slice().sort(function (a, b) {
      return a.txn_date < b.txn_date ? 1 : a.txn_date > b.txn_date ? -1 : (a.txn_ref < b.txn_ref ? 1 : -1);
    });
  }

  function nextRef(data, offset, now) {
    var d = now || new Date();
    var ymd = d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0");
    return "TXN-" + ymd + "-" + String(data.transactions.length + 1 + (offset || 0)).padStart(6, "0");
  }

  // ---------- queries ----------

  function summary(data) {
    var totals = { items: data.items.length, units: 0, out_of_stock: 0, low_stock: 0 };
    var byCat = {};
    data.items.forEach(function (it) {
      totals.units += it.quantity_in_stock;
      if (it.quantity_in_stock === 0) totals.out_of_stock++;
      if (isLow(it)) totals.low_stock++;
      var c = byCat[it.category] || (byCat[it.category] = { category: it.category, items: 0, units: 0 });
      c.items++;
      c.units += it.quantity_in_stock;
    });
    var byCategory = data.categories.filter(function (c) { return byCat[c]; }).map(function (c) { return byCat[c]; });
    return { totals: totals, byCategory: byCategory };
  }

  function searchItems(data, f) {
    f = f || {};
    var q = lower(f.q);
    return data.items.filter(function (it) {
      if (q && (lower(it.item_no) + " " + lower(it.description) + " " + lower(it.notes)).indexOf(q) < 0) return false;
      if (f.category && it.category !== f.category) return false;
      if (f.office && it.assigned_office !== f.office) return false;
      if (f.low && !isLow(it)) return false;
      return true;
    }).sort(function (a, b) { return a.item_no < b.item_no ? -1 : 1; });
  }

  function filterTransactions(data, f) {
    f = f || {};
    var q = lower(f.q);
    return newestFirst(data.transactions).filter(function (t) {
      if (f.type && t.txn_type !== f.type) return false;
      if (f.item && lower(t.item_no) !== lower(f.item)) return false;
      if (q && (lower(t.txn_ref) + " " + lower(t.item_no) + " " + lower(t.reference_no) + " " +
                lower(t.updated_by) + " " + lower(t.notes)).indexOf(q) < 0) return false;
      return true;
    });
  }

  /** Received and issued units per month, for the last `count` months of the data. */
  function monthlyMovement(data, count) {
    var end = String(data.as_of || "").slice(0, 7);
    if (!end) {
      data.transactions.forEach(function (t) { if (t.txn_date.slice(0, 7) > end) end = t.txn_date.slice(0, 7); });
    }
    var y = parseInt(end.slice(0, 4), 10), m = parseInt(end.slice(5, 7), 10);
    var months = [];
    for (var i = count - 1; i >= 0; i--) {
      var mm = m - i, yy = y;
      while (mm < 1) { mm += 12; yy--; }
      months.push({ key: yy + "-" + String(mm).padStart(2, "0"), label: MONTHS[mm - 1], received: 0, issued: 0 });
    }
    var index = {};
    months.forEach(function (mo) { index[mo.key] = mo; });
    data.transactions.forEach(function (t) {
      var mo = index[t.txn_date.slice(0, 7)];
      if (!mo) return;
      if (t.txn_type === RECEIVED) mo.received += t.quantity; else mo.issued += t.quantity;
    });
    return months;
  }

  // ---------- validation (same rules and messages as the real app's services.py) ----------

  function parseQuantity(raw) {
    if (raw == null || String(raw).trim() === "") return { error: "Quantity is required" };
    var f = Number(String(raw).trim());
    if (!isFinite(f)) return { error: "Quantity '" + raw + "' is not a number" };
    if (Math.floor(f) !== f) return { error: "Quantity '" + raw + "' must be a whole number" };
    if (f <= 0) return { error: "Quantity must be greater than zero" };
    return { value: f };
  }

  /** Validate one movement. Returns {errors, item, quantity, category, office}. */
  function validateTxn(data, input) {
    var t = {};
    ["txn_type", "item_no", "new_item_no", "description", "category", "assigned_office"].forEach(function (k) {
      t[k] = String(input[k] == null ? "" : input[k]).trim();
    });
    var errors = [];
    if (t.txn_type !== RECEIVED && t.txn_type !== ISSUED) {
      errors.push("TransactionType '" + t.txn_type + "' is not supported; use '" + RECEIVED + "' or '" + ISSUED + "'");
    }
    var qty = parseQuantity(input.quantity);
    if (qty.error) errors.push(qty.error);

    var item = null;
    if (!!t.item_no === !!t.new_item_no) {
      errors.push("Supply exactly one of ItemNo (existing item) or NewItemNo (new item)");
    } else if (t.item_no) {
      item = findItem(data, t.item_no);
      if (!item) errors.push("ItemNo '" + t.item_no + "' does not exist");
    } else if (t.txn_type === ISSUED) {
      errors.push("Stock Issued needs an existing ItemNo, not a NewItemNo");
    } else {
      if (findItem(data, t.new_item_no)) errors.push("NewItemNo '" + t.new_item_no + "' already exists");
      if (!t.description) errors.push("Description is required for a new item");
    }

    if (item) {
      t.category = t.category || item.category;
      t.assigned_office = t.assigned_office || item.assigned_office;
    }
    var category = matchChoice(data.categories, t.category);
    if (!category) errors.push(t.category ? "Category '" + t.category + "' is not a valid choice" : "Category is required");
    var office = matchChoice(data.offices, t.assigned_office);
    if (!office) {
      errors.push(t.assigned_office ? "AssignedOffice '" + t.assigned_office + "' is not a valid choice"
                                    : "AssignedOffice is required");
    }
    if (item && t.txn_type === ISSUED && qty.value != null && qty.value > item.quantity_in_stock) {
      errors.push("Cannot issue " + qty.value + " of '" + item.item_no + "': only " + item.quantity_in_stock + " available");
    }
    return { errors: errors, item: item, quantity: qty.value, category: category, office: office };
  }

  /** What the real app would have done with a valid movement (nothing is saved). */
  function describeOutcome(data, input, result, now) {
    var ref = nextRef(data, 0, now);
    if (!result.item) {
      return "Demo: this would be saved as " + ref + ", creating new item '" + String(input.new_item_no).trim() +
        "' with an opening stock of " + result.quantity + ".";
    }
    var before = result.item.quantity_in_stock;
    var after = input.txn_type === ISSUED ? before - result.quantity : before + result.quantity;
    return "Demo: this would be saved as " + ref + ". Stock of " + result.item.item_no + " would go from " +
      before + " to " + after + ".";
  }

  /** Example results for the bulk upload page, built from the sample data so the numbers are realistic. */
  function bulkExamples(data, now) {
    var issueItem = findItem(data, "IT-00016") || data.items[0];
    var accepted = [
      [RECEIVED, "IT-00011", 10], [RECEIVED, "IT-00039 (new)", 4], [ISSUED, "IT-00016", 2], [ISSUED, "IT-00023", 3]
    ].map(function (r, i) { return { ref: nextRef(data, i, now), type: r[0], item: r[1], qty: r[2] }; });
    var rejected = [
      "Row 3: NewItemNo 'IT-00005' already exists",
      "Row 4: Cannot issue " + (issueItem.quantity_in_stock + 5) + " of '" + issueItem.item_no + "': only " +
        issueItem.quantity_in_stock + " available",
      "Row 5: Category 'Tablet' is not a valid choice",
      "Row 6: Quantity must be greater than zero",
      "Row 7: Supply exactly one of ItemNo (existing item) or NewItemNo (new item)"
    ];
    return { accepted: accepted, rejected: rejected };
  }

  // ---------- page renderers (return HTML strings) ----------

  function renderHeader(page) {
    var links = NAV.map(function (n) {
      return '<a href="' + n[1] + '"' + (n[0] === page ? ' class="active" aria-current="page"' : "") + ">" + n[2] + "</a>";
    }).join("");
    return '<div class="demo-banner" role="note"><strong>Demo</strong> · Made-up sample data. ' +
      "Nothing you enter is saved or sent anywhere.</div>" +
      '<header><a class="brand" href="index.html">IT Inventory</a><nav aria-label="Main">' + links +
      '</nav><span class="user">Demo User</span></header>';
  }

  function txnTable(rows, emptyText) {
    var body = rows.map(function (t) {
      var inOut = t.txn_type === RECEIVED ? "in" : "out";
      return '<tr><td class="nowrap">' + esc(t.txn_ref) + '</td><td class="nowrap">' + esc(fmtDateTime(t.txn_date)) + "</td>" +
        '<td><span class="tag ' + inOut + '">' + esc(t.txn_type) + "</span>" + (t.new_item_no ? " <small>(new)</small>" : "") + "</td>" +
        '<td class="nowrap"><a href="' + itemUrl(t.item_no) + '">' + esc(t.item_no) + "</a></td>" +
        '<td class="num">' + esc(t.quantity) + "</td><td>" + esc(t.assigned_office) + "</td><td>" + esc(t.updated_by) + "</td>" +
        '<td class="nowrap">' + esc(t.reference_no) + "</td><td>" + esc(t.notes) + "</td></tr>";
    }).join("");
    if (!rows.length) body = '<tr><td colspan="9" class="empty">' + esc(emptyText || "No transactions.") + "</td></tr>";
    return '<div class="table-wrap"><table><thead><tr><th>Reference</th><th>Date (UTC)</th><th>Type</th><th>Item</th>' +
      '<th class="num">Qty</th><th>Office</th><th>By</th><th>Ref no.</th><th>Notes</th></tr></thead><tbody>' + body +
      "</tbody></table></div>";
  }

  function renderHome(data) {
    var s = summary(data), t = s.totals;
    var cards = '<div class="cards">' +
      '<a class="card" href="inventory.html"><span>' + t.items + "</span>Items</a>" +
      '<div class="card"><span>' + t.units + "</span>Units in stock</div>" +
      '<div class="card"><span>' + t.out_of_stock + "</span>Out of stock</div>" +
      '<a class="card' + (t.low_stock ? " warn" : "") + '" href="inventory.html?low=1"><span>' + t.low_stock +
      "</span>At or below reorder level</a></div>";

    var catRows = s.byCategory.map(function (c) {
      return '<tr><td><a href="inventory.html?category=' + encodeURIComponent(c.category) + '">' + esc(c.category) +
        '</a></td><td class="num">' + c.items + '</td><td class="num">' + c.units + "</td></tr>";
    }).join("");
    var low = data.items.filter(isLow).sort(function (a, b) {
      return (a.quantity_in_stock - a.reorder_level) - (b.quantity_in_stock - b.reorder_level);
    });
    var lowRows = low.map(function (i) {
      return '<tr><td><a href="' + itemUrl(i.item_no) + '">' + esc(i.item_no) + "</a></td><td>" + esc(i.description) +
        '</td><td class="num">' + i.quantity_in_stock + '</td><td class="num">' + i.reorder_level + "</td></tr>";
    }).join("") || '<tr><td colspan="4" class="empty">Nothing at or below its reorder level.</td></tr>';

    var months = monthlyMovement(data, 6);
    var max = 1;
    months.forEach(function (m) { max = Math.max(max, m.received, m.issued); });
    var bars = months.map(function (m) {
      return '<div class="bar-group"><div class="bars">' +
        '<div class="bar in" style="height:' + Math.round(m.received / max * 100) + '%" title="' + m.received + ' received"><span>' + m.received + "</span></div>" +
        '<div class="bar out" style="height:' + Math.round(m.issued / max * 100) + '%" title="' + m.issued + ' issued"><span>' + m.issued + "</span></div>" +
        '</div><div class="bar-label">' + m.label + "</div></div>";
    }).join("");

    return "<h1>Overview</h1>" + cards +
      '<div class="cols"><section><h2>Stock by category</h2><div class="table-wrap"><table><thead><tr><th>Category</th>' +
      '<th class="num">Items</th><th class="num">Units</th></tr></thead><tbody>' + catRows + "</tbody></table></div></section>" +
      '<section><h2>Low stock</h2><div class="table-wrap"><table><thead><tr><th>ItemNo</th><th>Description</th>' +
      '<th class="num">In stock</th><th class="num">Reorder at</th></tr></thead><tbody>' + lowRows + "</tbody></table></div></section></div>" +
      '<section><h2>Units moved per month</h2><div class="chart" role="img" aria-label="Units received and issued per month">' + bars + "</div>" +
      '<p class="legend"><span class="key in"></span>Received <span class="key out"></span>Issued</p></section>' +
      '<h2>Recent transactions <small><a href="transactions.html">View all</a></small></h2>' +
      txnTable(newestFirst(data.transactions).slice(0, 10));
  }

  function inventoryRows(rows) {
    if (!rows.length) return '<tr><td colspan="7" class="empty">No matching items.</td></tr>';
    return rows.map(function (i) {
      return "<tr" + (isLow(i) ? ' class="low"' : "") + '><td class="nowrap"><a href="' + itemUrl(i.item_no) + '">' + esc(i.item_no) +
        "</a></td><td>" + esc(i.description) + "</td><td>" + esc(i.category) + "</td><td>" + esc(i.assigned_office) +
        '</td><td class="num">' + i.quantity_in_stock + '</td><td class="num">' + i.reorder_level + "</td><td>" + esc(i.notes) + "</td></tr>";
    }).join("");
  }

  function renderInventory(data, f) {
    f = f || {};
    var rows = searchItems(data, f);
    return "<h1>Inventory</h1>" +
      '<form class="filters" id="inventory-filters" action="inventory.html" method="get" role="search">' +
      '<input name="q" value="' + esc(f.q || "") + '" placeholder="ItemNo, description, asset tag or serial…" aria-label="Search">' +
      '<select name="category" aria-label="Category">' + options(data.categories, f.category, "All categories") + "</select>" +
      '<select name="office" aria-label="Office">' + options(data.offices, f.office, "All offices") + "</select>" +
      '<label><input type="checkbox" name="low" value="1"' + (f.low ? " checked" : "") + "> Low stock only</label>" +
      "<button>Search</button></form>" +
      '<p class="hint" id="result-count">' + rows.length + " of " + data.items.length + " items</p>" +
      '<div class="table-wrap"><table><thead><tr><th>ItemNo</th><th>Description</th><th>Category</th><th>Office</th>' +
      '<th class="num">In stock</th><th class="num">Reorder at</th><th>Notes</th></tr></thead><tbody id="inventory-rows">' +
      inventoryRows(rows) + "</tbody></table></div>";
  }

  function renderItem(data, itemNo) {
    var item = findItem(data, itemNo);
    if (!item) {
      return "<h1>Item not found</h1><p>There is no item '" + esc(itemNo) + "' in the sample data. " +
        '<a href="inventory.html">Back to inventory</a></p>';
    }
    var history = filterTransactions(data, { item: item.item_no });
    return '<p><a href="inventory.html">← Inventory</a></p><h1>' + esc(item.item_no) + " <small>" + esc(item.description) + "</small></h1>" +
      '<div class="cards"><div class="card' + (isLow(item) ? " warn" : "") + '"><span>' + item.quantity_in_stock + "</span>In stock</div>" +
      '<div class="card"><span>' + item.reorder_level + "</span>Reorder level</div>" +
      '<div class="card"><span class="small">' + esc(item.category) + "</span>Category</div>" +
      '<div class="card"><span class="small">' + esc(item.assigned_office) + "</span>Assigned office</div></div>" +
      '<p><a class="button" href="receive.html?item=' + encodeURIComponent(item.item_no) + '">Receive stock</a> ' +
      '<a class="button" href="issue.html?item=' + encodeURIComponent(item.item_no) + '">Issue stock</a></p>' +
      "<details><summary>Edit item details</summary>" +
      '<form class="grid" id="item-form">' +
      '<label>Description <input name="description" value="' + esc(item.description) + '" required></label>' +
      '<label>Category <select name="category">' + options(data.categories, item.category) + "</select></label>" +
      '<label>Assigned office <select name="assigned_office">' + options(data.offices, item.assigned_office) + "</select></label>" +
      '<label>Reorder level <input name="reorder_level" type="number" min="0" value="' + item.reorder_level + '"></label>' +
      '<label class="wide">Notes (asset tag, serial number…) <textarea name="notes" rows="3">' + esc(item.notes) + "</textarea></label>" +
      '<p class="hint wide">Quantity can\'t be edited here. Every change goes through a Receive or Issue, so it is in the audit trail.</p>' +
      '<button>Save details</button><div class="wide" id="item-result" aria-live="polite"></div></form></details>' +
      "<h2>History <small>" + history.length + " movements</small></h2>" + txnTable(history);
  }

  function renderTransactions(data, f) {
    f = f || {};
    var rows = filterTransactions(data, f);
    var limit = f.all ? rows.length : 100;
    return "<h1>Transactions</h1><p class=\"hint\">The audit trail: every stock change is recorded here first.</p>" +
      '<form class="filters" id="txn-filters" action="transactions.html" method="get">' +
      '<input name="q" value="' + esc(f.q || "") + '" placeholder="Reference, item, ticket, person…" aria-label="Search">' +
      '<select name="type" aria-label="Type">' + options([RECEIVED, ISSUED], f.type, "All types") + "</select>" +
      "<button>Filter</button></form>" +
      '<div id="txn-results">' + txnResults(rows, limit) + "</div>";
  }

  function txnResults(rows, limit) {
    var more = rows.length > limit
      ? '<p class="hint">Showing the latest ' + limit + " of " + rows.length + '. <button type="button" class="link" id="show-all">Show all</button></p>'
      : '<p class="hint">' + rows.length + " transaction" + (rows.length === 1 ? "" : "s") + "</p>";
    return more + txnTable(rows.slice(0, limit), "No matching transactions.");
  }

  function renderTxnForm(data, type, f) {
    f = f || {};
    var isReceive = type === RECEIVED;
    var itemList = data.items.slice().sort(function (a, b) { return a.item_no < b.item_no ? -1 : 1; }).map(function (i) {
      return '<option value="' + esc(i.item_no) + '">' + esc(i.description) + " (" + i.quantity_in_stock + " in stock)</option>";
    }).join("");
    return "<h1>" + esc(type) + "</h1>" +
      '<p class="hint">' + (isReceive ? "Record stock arriving, for an existing item or a new one." : "Record stock handed out. You can't issue more than is in stock.") + "</p>" +
      '<form class="grid" id="txn-form" novalidate><input type="hidden" name="txn_type" value="' + esc(type) + '">' +
      (isReceive
        ? '<fieldset class="wide"><legend class="sr-only">Item</legend>' +
          '<label class="inline"><input type="radio" name="mode" value="existing" checked> Existing item</label>' +
          '<label class="inline"><input type="radio" name="mode" value="new"> New item (not in inventory yet)</label></fieldset>'
        : "") +
      '<div class="wide existing-only"><label>ItemNo <input name="item_no" list="item-nos" value="' + esc(f.item || "") + '" autocomplete="off" placeholder="e.g. IT-00011"></label>' +
      '<datalist id="item-nos">' + itemList + '</datalist><p class="hint" id="item-info" aria-live="polite"></p></div>' +
      (isReceive
        ? '<div class="wide new-only" hidden><label>New ItemNo <input name="new_item_no" placeholder="e.g. IT-00039"></label>' +
          '<label>Description <input name="description" placeholder="e.g. 27in curved monitor"></label></div>'
        : "") +
      '<label>Quantity <input name="quantity" type="number" min="1" step="1"></label>' +
      '<label>Category <select name="category">' + options(data.categories, "", "(use the item's category)") + "</select></label>" +
      '<label>Assigned office <select name="assigned_office">' + options(data.offices, "", "(use the item's office)") + "</select></label>" +
      '<label>Reference no. (ticket, PO) <input name="reference_no"></label>' +
      '<label class="wide">Notes (asset tag, serial number…) <textarea name="notes" rows="2"></textarea></label>' +
      "<button>Save " + esc(type) + '</button><div class="wide" id="txn-result" aria-live="polite"></div></form>';
  }

  function renderBulk(data) {
    return "<h1>Bulk upload</h1>" +
      "<p>Record many movements at once from an Excel workbook. Every row is checked before anything is saved, " +
      "and if any row has a problem <strong>nothing</strong> is imported. Each problem is listed with its row number.</p>" +
      '<ol class="steps"><li><a href="downloads/Inventory%20bulk%20upload%20template.xlsx" download>Download the template</a>. ' +
      'Its drop-down lists always hold the current categories and offices. (<a href="downloads/Example%20bulk%20upload.xlsx" download>Example filled in</a>)</li>' +
      "<li>Fill in one row per movement: Stock Received or Stock Issued.</li><li>Upload it here.</li></ol>" +
      '<form class="filters" id="bulk-form"><input type="file" name="workbook" accept=".xlsx" aria-label="Workbook">' +
      '<button>Upload and import</button></form>' +
      '<div id="bulk-result" aria-live="polite"></div>' +
      '<section class="examples"><h2>See what happens</h2><p class="hint">In this demo, files are not read or sent anywhere. These show the two possible results.</p>' +
      '<p><button type="button" class="secondary" data-example="accepted">Example: file accepted</button> ' +
      '<button type="button" class="secondary" data-example="rejected">Example: file rejected</button></p></section>';
  }

  function renderBulkResult(data, kind, fileName, now) {
    var ex = bulkExamples(data, now);
    var intro = fileName
      ? '<p class="hint">Demo: <strong>' + esc(fileName) + "</strong> was not read or sent anywhere. This is an example of the result you would see.</p>"
      : "";
    if (kind === "rejected") {
      return intro + '<div class="msg error"><strong>No transactions were created and no stock was changed.</strong> ' +
        "Fix these and upload again:<ul>" + ex.rejected.map(function (e) { return "<li>" + esc(e) + "</li>"; }).join("") + "</ul></div>";
    }
    var rows = ex.accepted.map(function (r) {
      return "<tr><td>" + esc(r.ref) + '</td><td><span class="tag ' + (r.type === RECEIVED ? "in" : "out") + '">' + esc(r.type) +
        "</span></td><td>" + esc(r.item) + '</td><td class="num">' + r.qty + "</td></tr>";
    }).join("");
    return intro + '<div class="msg ok"><strong>Imported ' + ex.accepted.length + " transactions</strong> (" +
      esc(ex.accepted[0].ref) + " to " + esc(ex.accepted[ex.accepted.length - 1].ref) + "). Stock levels updated.</div>" +
      '<div class="table-wrap"><table><thead><tr><th>Reference</th><th>Type</th><th>Item</th><th class="num">Qty</th></tr></thead><tbody>' +
      rows + "</tbody></table></div>";
  }

  function renderAdmin(data) {
    var lists = [["Categories", data.categories], ["Assigned offices", data.offices], ["Transaction types", data.transaction_types]];
    return "<h1>Admin</h1><div class=\"cols\">" + lists.map(function (l, i) {
      return "<section><h2>" + l[0] + '</h2><ul class="chips">' + l[1].map(function (v) { return "<li>" + esc(v) + "</li>"; }).join("") + "</ul>" +
        (i < 2 ? '<form class="filters admin-add"><input name="name" placeholder="Add a value" aria-label="New value">' +
          '<button>Add</button></form>' : "") + "</section>";
    }).join("") + '</div><div id="admin-result" aria-live="polite"></div>' +
      "<h2>About this demo</h2><ul>" +
      "<li>" + data.items.length + " made-up items and " + data.transactions.length + " movements, up to " + esc(fmtDate(data.as_of)) + ".</li>" +
      "<li>Stock levels are calculated from the movements, so every item's history adds up.</li>" +
      "<li>Forms are checked with the same rules as the full app, but nothing is saved.</li>" +
      "<li>The full app adds sign-in, a database, real bulk import and an audit trail of who did what.</li></ul>";
  }

  // ---------- browser wiring ----------

  function params(loc) {
    var p = new URLSearchParams(loc.search || "");
    return { q: p.get("q") || "", category: p.get("category") || "", office: p.get("office") || "",
             low: p.get("low") === "1", type: p.get("type") || "", item: p.get("item") || p.get("id") || "", all: p.get("all") === "1" };
  }

  function message(kind, lines) {
    if (typeof lines === "string") return '<div class="msg ' + kind + '">' + esc(lines) + "</div>";
    return '<div class="msg ' + kind + '"><ul>' + lines.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul></div>";
  }

  function formValues(form) {
    var out = {};
    new FormData(form).forEach(function (v, k) { out[k] = typeof v === "string" ? v : ""; });
    return out;
  }

  function wireInventory(doc, data, win) {
    var form = doc.getElementById("inventory-filters");
    function update() {
      var v = formValues(form);
      var f = { q: v.q, category: v.category, office: v.office, low: v.low === "1" };
      var rows = searchItems(data, f);
      doc.getElementById("inventory-rows").innerHTML = inventoryRows(rows);
      doc.getElementById("result-count").textContent = rows.length + " of " + data.items.length + " items";
      var qs = new URLSearchParams();
      if (f.q) qs.set("q", f.q);
      if (f.category) qs.set("category", f.category);
      if (f.office) qs.set("office", f.office);
      if (f.low) qs.set("low", "1");
      try { win.history.replaceState(null, "", "inventory.html" + (qs.toString() ? "?" + qs : "")); } catch (e) { /* file:// */ }
    }
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    form.addEventListener("submit", function (e) { e.preventDefault(); update(); });
  }

  function wireTransactions(doc, data, start) {
    var form = doc.getElementById("txn-filters");
    var showAll = start.all;
    function update() {
      var v = formValues(form);
      var rows = filterTransactions(data, { q: v.q, type: v.type });
      doc.getElementById("txn-results").innerHTML = txnResults(rows, showAll ? rows.length : 100);
    }
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    form.addEventListener("submit", function (e) { e.preventDefault(); update(); });
    doc.getElementById("txn-results").addEventListener("click", function (e) {
      if (e.target && e.target.id === "show-all") { showAll = true; update(); }
    });
  }

  function wireTxnForm(doc, data) {
    var form = doc.getElementById("txn-form");
    var result = doc.getElementById("txn-result");
    var info = doc.getElementById("item-info");
    function mode() {
      var r = form.querySelector("input[name=mode]:checked");
      return r ? r.value : "existing";
    }
    function sync() {
      var isNew = mode() === "new";
      form.querySelectorAll(".existing-only").forEach(function (el) { el.hidden = isNew; });
      form.querySelectorAll(".new-only").forEach(function (el) { el.hidden = !isNew; });
    }
    function showItem() {
      var item = findItem(data, form.elements.item_no.value);
      info.textContent = item ? item.description + " · " + item.quantity_in_stock + " in stock · " + item.category +
        " · " + item.assigned_office : "";
    }
    form.querySelectorAll("input[name=mode]").forEach(function (r) { r.addEventListener("change", sync); });
    form.elements.item_no.addEventListener("input", showItem);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = formValues(form);
      var input = {
        txn_type: v.txn_type, quantity: v.quantity, description: v.description || "",
        item_no: mode() === "new" ? "" : v.item_no, new_item_no: mode() === "new" ? v.new_item_no : "",
        category: v.category, assigned_office: v.assigned_office
      };
      var r = validateTxn(data, input);
      result.innerHTML = r.errors.length ? message("error", r.errors) : message("ok", describeOutcome(data, input, r) + " Nothing is saved in the demo.");
    });
    sync();
    showItem();
  }

  function wireBulk(doc, data) {
    var form = doc.getElementById("bulk-form");
    var out = doc.getElementById("bulk-result");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var file = form.elements.workbook.files && form.elements.workbook.files[0];
      if (!file) { out.innerHTML = message("error", "Choose a workbook to upload."); return; }
      if (!/\.xlsx$/i.test(file.name)) { out.innerHTML = message("error", "'" + file.name + "' is not an .xlsx workbook."); return; }
      out.innerHTML = renderBulkResult(data, "accepted", file.name);
    });
    doc.querySelectorAll("[data-example]").forEach(function (b) {
      b.addEventListener("click", function () {
        out.innerHTML = renderBulkResult(data, b.getAttribute("data-example"));
        out.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function wireDemoNotice(doc, selector, outId, text) {
    doc.querySelectorAll(selector).forEach(function (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        doc.getElementById(outId).innerHTML = message("ok", text);
      });
    });
  }

  function start(doc, data, win) {
    var page = doc.body.getAttribute("data-page");
    var app = doc.getElementById("app");
    doc.getElementById("site-header").innerHTML = renderHeader(page);
    if (!data) {
      app.innerHTML = message("error", "The sample data could not be loaded (data/demo-data.js).");
      return;
    }
    var p = params(win.location);
    var renderers = {
      home: function () { return renderHome(data); },
      inventory: function () { return renderInventory(data, p); },
      item: function () { return renderItem(data, p.item); },
      transactions: function () { return renderTransactions(data, p); },
      receive: function () { return renderTxnForm(data, RECEIVED, p); },
      issue: function () { return renderTxnForm(data, ISSUED, p); },
      bulk: function () { return renderBulk(data); },
      admin: function () { return renderAdmin(data); }
    };
    app.innerHTML = (renderers[page] || renderers.home)();
    if (page === "inventory") wireInventory(doc, data, win);
    if (page === "transactions") wireTransactions(doc, data, p);
    if (page === "receive" || page === "issue") wireTxnForm(doc, data);
    if (page === "bulk") wireBulk(doc, data);
    if (page === "item" && doc.getElementById("item-form")) {
      wireDemoNotice(doc, "#item-form", "item-result", "Demo: the item details would be saved. Nothing is saved in the demo.");
    }
    if (page === "admin") wireDemoNotice(doc, ".admin-add", "admin-result", "Demo: the value would be added to the list. Nothing is saved in the demo.");
  }

  if (typeof document !== "undefined" && typeof window !== "undefined") {
    document.addEventListener("DOMContentLoaded", function () { start(document, window.DEMO_DATA, window); });
  }

  return {
    RECEIVED: RECEIVED, ISSUED: ISSUED, esc: esc, fmtDate: fmtDate, findItem: findItem, isLow: isLow,
    summary: summary, searchItems: searchItems, filterTransactions: filterTransactions, monthlyMovement: monthlyMovement,
    validateTxn: validateTxn, describeOutcome: describeOutcome, bulkExamples: bulkExamples,
    renderHeader: renderHeader, renderHome: renderHome, renderInventory: renderInventory, renderItem: renderItem,
    renderTransactions: renderTransactions, renderTxnForm: renderTxnForm, renderBulk: renderBulk,
    renderBulkResult: renderBulkResult, renderAdmin: renderAdmin, params: params
  };
});
