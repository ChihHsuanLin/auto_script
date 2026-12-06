(() => {
  "use strict";

  const STORAGE_KEY = "accounting-trip-v1";
  const EPS = 0.05;

  /** @typedef {{ id: string, name: string }} Person */
  /** @typedef {{ name: string, amount: number, personId: string }} ExpenseItem */
  /** @typedef {{
   *   id: string,
   *   title: string,
   *   payerId: string,
   *   amount: number,
   *   splitType: "equal" | "custom",
   *   participantIds: string[],
   *   customShares: Record<string, number>,
   *   items: ExpenseItem[],
   *   photoDataUrl?: string
   * }} Expense */
  /** @typedef {{ title: string, people: Person[], expenses: Expense[] }} Trip */

  /** @type {Trip} */
  let trip = emptyTrip();
  /** @type {string | null} */
  let editingExpenseId = null;
  /** @type {string | undefined} */
  let draftPhotoDataUrl = undefined;
  /** @type {ExpenseItem[]} */
  let draftItems = [];

  const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const tripTitle = /** @type {HTMLInputElement} */ ($("tripTitle"));
  const personName = /** @type {HTMLInputElement} */ ($("personName"));
  const peopleList = /** @type {HTMLUListElement} */ ($("peopleList"));
  const expenseList = /** @type {HTMLUListElement} */ ($("expenseList"));
  const expenseEmpty = $("expenseEmpty");
  const balanceList = /** @type {HTMLUListElement} */ ($("balanceList"));
  const balanceEmpty = $("balanceEmpty");
  const transferList = /** @type {HTMLUListElement} */ ($("transferList"));
  const transferEmpty = $("transferEmpty");
  const toastEl = $("toast");
  const modal = /** @type {HTMLDialogElement} */ ($("expenseModal"));
  const expenseForm = /** @type {HTMLFormElement} */ ($("expenseForm"));
  const expTitle = /** @type {HTMLInputElement} */ ($("expTitle"));
  const expPayer = /** @type {HTMLSelectElement} */ ($("expPayer"));
  const expAmount = /** @type {HTMLInputElement} */ ($("expAmount"));
  const equalParticipants = $("equalParticipants");
  const equalPreview = $("equalPreview");
  const equalPanel = $("equalPanel");
  const customPanel = $("customPanel");
  const customShares = $("customShares");
  const customSumHint = $("customSumHint");
  const itemsList = $("itemsList");
  const itemsDetails = /** @type {HTMLDetailsElement} */ ($("itemsDetails"));
  const expPhoto = /** @type {HTMLInputElement} */ ($("expPhoto"));
  const photoPreview = $("photoPreview");
  const photoImg = /** @type {HTMLImageElement} */ ($("photoImg"));

  function emptyTrip() {
    return { title: "", people: [], expenses: [] };
  }

  function uid() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function round1(n) {
    return Math.round((Number(n) + Number.EPSILON) * 10) / 10;
  }

  function formatMoney(n) {
    const v = round1(n);
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  }

  function personNameById(id) {
    return trip.people.find((p) => p.id === id)?.name ?? "？";
  }

  function showToast(msg) {
    toastEl.hidden = false;
    toastEl.textContent = msg;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      toastEl.hidden = true;
    }, 2200);
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trip));
    } catch {
      showToast("本機儲存失敗（可能是照片太大）");
    }
  }

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function tripForShare(source, includePhotos) {
    return {
      title: source.title,
      people: source.people.map((p) => ({ id: p.id, name: p.name })),
      expenses: source.expenses.map((e) => {
        /** @type {Expense} */
        const row = {
          id: e.id,
          title: e.title,
          payerId: e.payerId,
          amount: e.amount,
          splitType: e.splitType,
          participantIds: [...(e.participantIds || [])],
          customShares: { ...(e.customShares || {}) },
          items: (e.items || []).map((it) => ({
            name: it.name,
            amount: it.amount,
            personId: it.personId,
          })),
        };
        if (includePhotos && e.photoDataUrl) {
          row.photoDataUrl = e.photoDataUrl;
        }
        return row;
      }),
    };
  }

  function tripHasPhotos(data) {
    return Boolean(
      data?.expenses?.some(
        (e) => typeof e.photoDataUrl === "string" && e.photoDataUrl.length > 0
      )
    );
  }

  function encodeShareHash(data) {
    const json = JSON.stringify(data);
    const bytes = new TextEncoder().encode(json);
    let bin = "";
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeShareHash(hash) {
    try {
      let b64 = hash.replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const bin = atob(b64);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return null;
    }
  }

  function normalizeTrip(data) {
    if (!data || typeof data !== "object") return emptyTrip();
    return {
      title: String(data.title || ""),
      people: Array.isArray(data.people)
        ? data.people
            .filter((p) => p && p.id && p.name)
            .map((p) => ({ id: String(p.id), name: String(p.name) }))
        : [],
      expenses: Array.isArray(data.expenses)
        ? data.expenses
            .filter((e) => e && e.id && e.payerId != null)
            .map((e) => ({
              id: String(e.id),
              title: String(e.title || ""),
              payerId: String(e.payerId),
              amount: Number(e.amount) || 0,
              splitType: e.splitType === "custom" ? "custom" : "equal",
              participantIds: Array.isArray(e.participantIds)
                ? e.participantIds.map(String)
                : [],
              customShares:
                e.customShares && typeof e.customShares === "object"
                  ? Object.fromEntries(
                      Object.entries(e.customShares).map(([k, v]) => [
                        String(k),
                        Number(v) || 0,
                      ])
                    )
                  : {},
              items: Array.isArray(e.items)
                ? e.items.map((it) => ({
                    name: String(it.name || ""),
                    amount: Number(it.amount) || 0,
                    personId: String(it.personId || ""),
                  }))
                : [],
              photoDataUrl:
                typeof e.photoDataUrl === "string" ? e.photoDataUrl : undefined,
            }))
        : [],
    };
  }

  /** Per-person share for one expense */
  function sharesForExpense(expense) {
    /** @type {Record<string, number>} */
    const shares = {};
    if (expense.splitType === "equal") {
      const ids = (expense.participantIds || []).filter((id) =>
        trip.people.some((p) => p.id === id)
      );
      if (ids.length === 0) return shares;
      const each = round1(expense.amount / ids.length);
      ids.forEach((id) => {
        shares[id] = each;
      });
      return shares;
    }
    for (const [id, amt] of Object.entries(expense.customShares || {})) {
      const n = Number(amt) || 0;
      if (n !== 0) shares[id] = round1(n);
    }
    return shares;
  }

  function computeBalances() {
    /** @type {Record<string, { paid: number, owed: number, net: number }>} */
    const map = {};
    trip.people.forEach((p) => {
      map[p.id] = { paid: 0, owed: 0, net: 0 };
    });

    trip.expenses.forEach((exp) => {
      if (!map[exp.payerId]) return;
      map[exp.payerId].paid = round1(map[exp.payerId].paid + exp.amount);
      const shares = sharesForExpense(exp);
      for (const [id, amt] of Object.entries(shares)) {
        if (!map[id]) continue;
        map[id].owed = round1(map[id].owed + amt);
      }
    });

    for (const id of Object.keys(map)) {
      map[id].net = round1(map[id].paid - map[id].owed);
    }
    return map;
  }

  function settleTransfers(balances) {
    const creditors = [];
    const debtors = [];
    for (const [id, b] of Object.entries(balances)) {
      if (b.net > EPS) creditors.push({ id, amount: b.net });
      else if (b.net < -EPS) debtors.push({ id, amount: -b.net });
    }
    creditors.sort((a, b) => b.amount - a.amount);
    debtors.sort((a, b) => b.amount - a.amount);

    /** @type {{ from: string, to: string, amount: number }[]} */
    const transfers = [];
    let i = 0;
    let j = 0;
    while (i < debtors.length && j < creditors.length) {
      const pay = Math.min(debtors[i].amount, creditors[j].amount);
      const amount = round1(pay);
      if (amount > EPS) {
        transfers.push({
          from: debtors[i].id,
          to: creditors[j].id,
          amount,
        });
      }
      debtors[i].amount = round1(debtors[i].amount - amount);
      creditors[j].amount = round1(creditors[j].amount - amount);
      if (debtors[i].amount <= EPS) i += 1;
      if (creditors[j].amount <= EPS) j += 1;
    }
    return transfers;
  }

  function buildResultText(balances, transfers) {
    const lines = [];
    const title = trip.title.trim() || "分帳結果";
    lines.push(`【${title}】`);
    lines.push("");
    lines.push("每人淨額（正＝別人欠你／負＝你要付）：");
    trip.people.forEach((p) => {
      const b = balances[p.id];
      const sign = b.net > 0 ? "+" : "";
      lines.push(`· ${p.name}：${sign}${formatMoney(b.net)}`);
    });
    lines.push("");
    if (transfers.length === 0) {
      lines.push("建議轉帳：無需轉帳");
    } else {
      lines.push("建議轉帳：");
      transfers.forEach((t) => {
        lines.push(
          `· ${personNameById(t.from)} → ${personNameById(t.to)} $${formatMoney(t.amount)}`
        );
      });
    }
    lines.push("");
    lines.push("（金額顯示至小數第 1 位，分享時可再手動捨入）");
    return lines.join("\n");
  }

  function renderPeople() {
    $("peopleCount").textContent = String(trip.people.length);
    peopleList.innerHTML = "";
    trip.people.forEach((p) => {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = p.name;
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-secondary btn-sm";
      editBtn.textContent = "改名";
      editBtn.addEventListener("click", () => renamePerson(p.id));
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger btn-sm";
      delBtn.textContent = "刪除";
      delBtn.addEventListener("click", () => removePerson(p.id));
      li.append(name, editBtn, delBtn);
      peopleList.appendChild(li);
    });
  }

  function expenseSummary(exp) {
    const payer = personNameById(exp.payerId);
    if (exp.splitType === "equal") {
      const n = (exp.participantIds || []).length;
      const each = n ? round1(exp.amount / n) : 0;
      return `${payer} 付 $${formatMoney(exp.amount)} · 均分 ${n} 人（每人 $${formatMoney(each)}）`;
    }
    const parts = Object.entries(exp.customShares || {})
      .filter(([, v]) => Number(v) > 0)
      .map(([id, v]) => `${personNameById(id)} $${formatMoney(v)}`);
    return `${payer} 付 $${formatMoney(exp.amount)} · 自訂：${parts.join("、") || "—"}`;
  }

  function renderExpenses() {
    $("expenseCount").textContent = String(trip.expenses.length);
    expenseList.innerHTML = "";
    expenseEmpty.hidden = trip.expenses.length > 0;

    trip.expenses.forEach((exp) => {
      const li = document.createElement("li");

      if (exp.photoDataUrl) {
        const img = document.createElement("img");
        img.className = "expense-thumb";
        img.src = exp.photoDataUrl;
        img.alt = "";
        li.appendChild(img);
      } else {
        const ph = document.createElement("div");
        ph.className = "expense-thumb placeholder";
        ph.textContent = "無圖";
        li.appendChild(ph);
      }

      const body = document.createElement("div");
      body.className = "expense-body";
      const title = document.createElement("p");
      title.className = "title";
      title.textContent = exp.title || "未命名款項";
      const meta = document.createElement("p");
      meta.className = "meta-line";
      meta.textContent = expenseSummary(exp);
      body.append(title, meta);
      li.appendChild(body);

      const actions = document.createElement("div");
      actions.className = "expense-actions";
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-secondary btn-sm";
      editBtn.textContent = "編輯";
      editBtn.addEventListener("click", () => openExpenseModal(exp.id));
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger btn-sm";
      delBtn.textContent = "刪除";
      delBtn.addEventListener("click", () => {
        if (confirm(`刪除款項「${exp.title || "未命名"}」？`)) {
          trip.expenses = trip.expenses.filter((e) => e.id !== exp.id);
          persistAndRender();
        }
      });
      actions.append(editBtn, delBtn);
      li.appendChild(actions);
      expenseList.appendChild(li);
    });
  }

  function renderSettle() {
    const balances = computeBalances();
    const transfers = settleTransfers(balances);

    balanceList.innerHTML = "";
    transferList.innerHTML = "";
    const hasPeople = trip.people.length > 0;
    balanceEmpty.hidden = hasPeople;
    transferEmpty.hidden = transfers.length > 0;

    trip.people.forEach((p) => {
      const b = balances[p.id];
      const li = document.createElement("li");
      const left = document.createElement("span");
      left.textContent = p.name;
      const right = document.createElement("span");
      right.className = "amount";
      if (b.net > EPS) right.classList.add("positive");
      else if (b.net < -EPS) right.classList.add("negative");
      const sign = b.net > 0 ? "+" : "";
      right.textContent = `${sign}$${formatMoney(b.net)}`;
      const detail = document.createElement("span");
      detail.style.cssText =
        "display:block;width:100%;font-size:0.78rem;color:var(--muted);margin-top:0.15rem";
      detail.textContent = `已付 $${formatMoney(b.paid)} · 應攤 $${formatMoney(b.owed)}`;
      const wrap = document.createElement("div");
      wrap.style.flex = "1";
      wrap.append(left, detail);
      li.append(wrap, right);
      balanceList.appendChild(li);
    });

    transfers.forEach((t) => {
      const li = document.createElement("li");
      const left = document.createElement("span");
      left.innerHTML = `${escapeHtml(personNameById(t.from))}<span class="arrow">→</span>${escapeHtml(personNameById(t.to))}`;
      const right = document.createElement("span");
      right.className = "amount";
      right.textContent = `$${formatMoney(t.amount)}`;
      li.append(left, right);
      transferList.appendChild(li);
    });

    if (hasPeople && transfers.length === 0 && trip.expenses.length > 0) {
      transferEmpty.hidden = false;
      transferEmpty.textContent = "目前無需轉帳。";
    } else if (!hasPeople) {
      transferEmpty.hidden = false;
      transferEmpty.textContent = "加入參與者與款項後會顯示。";
    }

    return { balances, transfers };
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function persistAndRender() {
    saveLocal();
    renderAll();
  }

  function renderAll() {
    tripTitle.value = trip.title;
    renderPeople();
    renderExpenses();
    renderSettle();
    $("addExpenseBtn").disabled = trip.people.length === 0;
  }

  function addPerson() {
    const name = personName.value.trim();
    if (!name) {
      personName.focus();
      return;
    }
    if (trip.people.some((p) => p.name === name)) {
      showToast("已有同名參與者");
      return;
    }
    trip.people.push({ id: uid(), name });
    personName.value = "";
    persistAndRender();
    personName.focus();
  }

  function renamePerson(id) {
    const p = trip.people.find((x) => x.id === id);
    if (!p) return;
    const next = prompt("新名字", p.name);
    if (next == null) return;
    const name = next.trim();
    if (!name) return;
    if (trip.people.some((x) => x.id !== id && x.name === name)) {
      showToast("已有同名參與者");
      return;
    }
    p.name = name;
    persistAndRender();
  }

  function removePerson(id) {
    const used = trip.expenses.some(
      (e) =>
        e.payerId === id ||
        (e.participantIds || []).includes(id) ||
        (e.customShares && e.customShares[id] != null) ||
        (e.items || []).some((it) => it.personId === id)
    );
    if (used && !confirm("此人已出現在某些款項中，刪除後相關分攤資料也會移除，確定？")) {
      return;
    }
    trip.people = trip.people.filter((p) => p.id !== id);
    trip.expenses.forEach((e) => {
      if (e.payerId === id) e.payerId = trip.people[0]?.id || "";
      e.participantIds = (e.participantIds || []).filter((x) => x !== id);
      if (e.customShares) delete e.customShares[id];
      e.items = (e.items || []).filter((it) => it.personId !== id);
    });
    trip.expenses = trip.expenses.filter((e) => e.payerId);
    persistAndRender();
  }

  function selectedSplitType() {
    const el = /** @type {HTMLInputElement | null} */ (
      document.querySelector('input[name="splitType"]:checked')
    );
    return el?.value === "custom" ? "custom" : "equal";
  }

  function fillPayerSelect(selectedId) {
    expPayer.innerHTML = "";
    trip.people.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      if (p.id === selectedId) opt.selected = true;
      expPayer.appendChild(opt);
    });
  }

  function renderEqualChecks(selectedIds) {
    equalParticipants.innerHTML = "";
    const set = new Set(selectedIds);
    trip.people.forEach((p) => {
      const label = document.createElement("label");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.value = p.id;
      cb.checked = set.has(p.id);
      cb.addEventListener("change", updateEqualPreview);
      label.append(cb, document.createTextNode(p.name));
      equalParticipants.appendChild(label);
    });
    updateEqualPreview();
  }

  function updateEqualPreview() {
    const ids = [...equalParticipants.querySelectorAll("input:checked")].map(
      (el) => /** @type {HTMLInputElement} */ (el).value
    );
    const amount = Number(expAmount.value) || 0;
    if (ids.length === 0) {
      equalPreview.textContent = "請至少勾選一人。";
      equalPreview.classList.add("warn");
      return;
    }
    const each = round1(amount / ids.length);
    equalPreview.classList.remove("warn");
    equalPreview.textContent = `均分 ${ids.length} 人 → 每人 $${formatMoney(each)}`;
  }

  function renderCustomShareInputs(shares) {
    customShares.innerHTML = "";
    trip.people.forEach((p) => {
      const label = document.createElement("label");
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = p.name;
      const input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.step = "0.1";
      input.dataset.personId = p.id;
      input.value =
        shares[p.id] != null && shares[p.id] !== 0
          ? String(shares[p.id])
          : "";
      input.placeholder = "0";
      input.addEventListener("input", updateCustomSumHint);
      label.append(name, input);
      customShares.appendChild(label);
    });
    updateCustomSumHint();
  }

  function readCustomSharesFromForm() {
    /** @type {Record<string, number>} */
    const shares = {};
    customShares.querySelectorAll("input[data-person-id]").forEach((el) => {
      const input = /** @type {HTMLInputElement} */ (el);
      const v = Number(input.value);
      if (!Number.isNaN(v) && v !== 0) shares[input.dataset.personId] = round1(v);
    });
    return shares;
  }

  function updateCustomSumHint() {
    const shares = readCustomSharesFromForm();
    const sum = round1(
      Object.values(shares).reduce((a, b) => a + b, 0)
    );
    const amount = round1(Number(expAmount.value) || 0);
    const diff = round1(amount - sum);
    if (Math.abs(diff) <= EPS) {
      customSumHint.classList.remove("warn");
      customSumHint.textContent = `加總 $${formatMoney(sum)}＝款項金額 ✓`;
    } else {
      customSumHint.classList.add("warn");
      customSumHint.textContent = `加總 $${formatMoney(sum)}，與款項 $${formatMoney(amount)} 差 $${formatMoney(diff)}`;
    }
  }

  function renderItems() {
    itemsList.innerHTML = "";
    draftItems.forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "item-row";

      const nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.placeholder = "項目";
      nameInput.value = item.name;
      nameInput.addEventListener("input", () => {
        draftItems[idx].name = nameInput.value;
      });

      const amtInput = document.createElement("input");
      amtInput.type = "number";
      amtInput.min = "0";
      amtInput.step = "0.1";
      amtInput.placeholder = "金額";
      amtInput.value = item.amount ? String(item.amount) : "";
      amtInput.addEventListener("input", () => {
        draftItems[idx].amount = Number(amtInput.value) || 0;
        applyItemsToCustomShares();
      });

      const select = document.createElement("select");
      trip.people.forEach((p) => {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = p.name;
        if (p.id === item.personId) opt.selected = true;
        select.appendChild(opt);
      });
      if (!item.personId && trip.people[0]) {
        draftItems[idx].personId = trip.people[0].id;
      }
      select.addEventListener("change", () => {
        draftItems[idx].personId = select.value;
        applyItemsToCustomShares();
      });

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "btn btn-danger btn-sm item-remove";
      removeBtn.textContent = "刪除列";
      removeBtn.addEventListener("click", () => {
        draftItems.splice(idx, 1);
        renderItems();
        applyItemsToCustomShares();
      });

      row.append(nameInput, amtInput, select, removeBtn);
      itemsList.appendChild(row);
    });
  }

  function applyItemsToCustomShares() {
    if (draftItems.length === 0) return;
    /** @type {Record<string, number>} */
    const shares = {};
    trip.people.forEach((p) => {
      shares[p.id] = 0;
    });
    draftItems.forEach((it) => {
      if (!it.personId) return;
      shares[it.personId] = round1((shares[it.personId] || 0) + (Number(it.amount) || 0));
    });
    customShares.querySelectorAll("input[data-person-id]").forEach((el) => {
      const input = /** @type {HTMLInputElement} */ (el);
      const id = input.dataset.personId;
      const v = shares[id] || 0;
      input.value = v ? String(v) : "";
    });
    updateCustomSumHint();
  }

  function setSplitPanels() {
    const type = selectedSplitType();
    equalPanel.hidden = type !== "equal";
    customPanel.hidden = type !== "custom";
    if (type === "equal") updateEqualPreview();
    else updateCustomSumHint();
  }

  function setPhotoPreview(dataUrl) {
    draftPhotoDataUrl = dataUrl;
    if (dataUrl) {
      photoPreview.hidden = false;
      photoImg.src = dataUrl;
    } else {
      photoPreview.hidden = true;
      photoImg.removeAttribute("src");
      expPhoto.value = "";
    }
  }

  function openExpenseModal(expenseId) {
    if (trip.people.length === 0) {
      showToast("請先新增參與者");
      return;
    }
    editingExpenseId = expenseId || null;
    $("modalTitle").textContent = expenseId ? "編輯款項" : "新增款項";

    const existing = expenseId
      ? trip.expenses.find((e) => e.id === expenseId)
      : null;

    expTitle.value = existing?.title || "";
    expAmount.value = existing ? String(existing.amount) : "";
    fillPayerSelect(existing?.payerId || trip.people[0].id);

    const splitType = existing?.splitType || "equal";
    document.querySelectorAll('input[name="splitType"]').forEach((el) => {
      const input = /** @type {HTMLInputElement} */ (el);
      input.checked = input.value === splitType;
    });

    const equalIds =
      existing?.participantIds?.length
        ? existing.participantIds
        : trip.people.map((p) => p.id);
    renderEqualChecks(equalIds);
    renderCustomShareInputs(existing?.customShares || {});

    draftItems = (existing?.items || []).map((it) => ({ ...it }));
    itemsDetails.open = draftItems.length > 0;
    renderItems();
    setPhotoPreview(existing?.photoDataUrl);
    setSplitPanels();

    if (typeof modal.showModal === "function") modal.showModal();
    else modal.setAttribute("open", "");
    expTitle.focus();
  }

  function closeModal() {
    if (typeof modal.close === "function") modal.close();
    else modal.removeAttribute("open");
    editingExpenseId = null;
    draftItems = [];
    setPhotoPreview(undefined);
  }

  function saveExpenseFromForm(ev) {
    ev.preventDefault();
    if (trip.people.length === 0) return;

    const title = expTitle.value.trim();
    const payerId = expPayer.value;
    const amount = round1(Number(expAmount.value));
    if (!title) {
      expTitle.focus();
      return;
    }
    if (!(amount > 0)) {
      showToast("請輸入大於 0 的金額");
      expAmount.focus();
      return;
    }
    if (!payerId) {
      showToast("請選擇付款人");
      return;
    }

    const splitType = selectedSplitType();
    /** @type {string[]} */
    let participantIds = [];
    /** @type {Record<string, number>} */
    let custom = {};

    if (splitType === "equal") {
      participantIds = [
        ...equalParticipants.querySelectorAll("input:checked"),
      ].map((el) => /** @type {HTMLInputElement} */ (el).value);
      if (participantIds.length === 0) {
        showToast("均分請至少勾選一人");
        return;
      }
    } else {
      custom = readCustomSharesFromForm();
      const sum = round1(Object.values(custom).reduce((a, b) => a + b, 0));
      if (Math.abs(sum - amount) > EPS) {
        showToast("自訂金額加總必須等於款項金額");
        return;
      }
      if (Object.keys(custom).length === 0) {
        showToast("請至少填一人的負擔金額");
        return;
      }
    }

    /** @type {Expense} */
    const payload = {
      id: editingExpenseId || uid(),
      title,
      payerId,
      amount,
      splitType,
      participantIds,
      customShares: custom,
      items: draftItems
        .filter((it) => it.personId && (it.amount || it.name))
        .map((it) => ({
          name: it.name.trim(),
          amount: round1(Number(it.amount) || 0),
          personId: it.personId,
        })),
      photoDataUrl: draftPhotoDataUrl,
    };

    if (editingExpenseId) {
      const idx = trip.expenses.findIndex((e) => e.id === editingExpenseId);
      if (idx >= 0) trip.expenses[idx] = payload;
    } else {
      trip.expenses.push(payload);
    }

    closeModal();
    persistAndRender();
    showToast("已儲存款項");
  }

  function clearAll() {
    if (!confirm("確定清空全部參與者與款項？此動作無法復原。")) return;
    trip = emptyTrip();
    localStorage.removeItem(STORAGE_KEY);
    history.replaceState(null, "", location.pathname + location.search);
    renderAll();
    showToast("已清空");
  }

  async function copyText() {
    const { balances, transfers } = renderSettle();
    const text = buildResultText(balances, transfers);
    try {
      await navigator.clipboard.writeText(text);
      showToast("已複製文字結果");
    } catch {
      window.prompt("請手動複製以下內容：", text);
    }
  }

  async function copyLink(includePhotos) {
    if (includePhotos && !tripHasPhotos(trip)) {
      showToast("目前沒有照片，仍複製無圖內容的含圖連結");
    }
    const data = tripForShare(trip, includePhotos);
    const hash = encodeShareHash(data);
    const url = `${location.origin}${location.pathname}${location.search}#${hash}`;
    const label = includePhotos ? "含圖" : "無圖";
    const tooLong = url.length > 8000;
    try {
      await navigator.clipboard.writeText(url);
      if (tooLong) {
        showToast(
          includePhotos
            ? "已複製含圖連結，但可能過長；打不開請改用無圖連結"
            : "已複製無圖連結，但資料偏多可能過長"
        );
      } else {
        showToast(`已複製分享連結（${label}）`);
      }
    } catch {
      window.prompt(`請手動複製連結（${label}）：`, url);
    }
  }

  function readPhotoFile(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("請選擇圖片檔");
      return;
    }
    const maxBytes = 1.2 * 1024 * 1024;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      if (file.size > maxBytes) {
        compressImage(dataUrl, 1280, 0.72).then((out) => setPhotoPreview(out));
      } else {
        setPhotoPreview(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  }

  function compressImage(dataUrl, maxSide, quality) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        const scale = Math.min(1, maxSide / Math.max(width, height));
        width = Math.round(width * scale);
        height = Math.round(height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  // Events
  $("addPersonBtn").addEventListener("click", addPerson);
  personName.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addPerson();
    }
  });
  tripTitle.addEventListener("input", () => {
    trip.title = tripTitle.value;
    saveLocal();
  });
  $("addExpenseBtn").addEventListener("click", () => openExpenseModal(null));
  $("closeModalBtn").addEventListener("click", closeModal);
  $("cancelModalBtn").addEventListener("click", closeModal);
  expenseForm.addEventListener("submit", saveExpenseFromForm);
  document.querySelectorAll('input[name="splitType"]').forEach((el) => {
    el.addEventListener("change", setSplitPanels);
  });
  expAmount.addEventListener("input", () => {
    updateEqualPreview();
    updateCustomSumHint();
  });
  $("addItemBtn").addEventListener("click", () => {
    draftItems.push({
      name: "",
      amount: 0,
      personId: trip.people[0]?.id || "",
    });
    itemsDetails.open = true;
    renderItems();
  });
  expPhoto.addEventListener("change", () => {
    const file = expPhoto.files?.[0];
    if (file) readPhotoFile(file);
  });
  $("removePhotoBtn").addEventListener("click", () => setPhotoPreview(undefined));
  $("copyTextBtn").addEventListener("click", copyText);
  $("copyLinkBtn").addEventListener("click", () => copyLink(false));
  $("copyLinkWithPhotosBtn").addEventListener("click", () => copyLink(true));
  $("clearAllBtn").addEventListener("click", clearAll);

  modal.addEventListener("cancel", (e) => {
    e.preventDefault();
    closeModal();
  });

  // Boot
  const fromHash = location.hash ? decodeShareHash(location.hash.slice(1)) : null;
  if (fromHash) {
    trip = normalizeTrip(fromHash);
    saveLocal();
    showToast(
      tripHasPhotos(trip)
        ? "已從分享連結載入（含照片）"
        : "已從分享連結載入（無照片）"
    );
  } else {
    const local = loadLocal();
    if (local) trip = normalizeTrip(local);
  }
  renderAll();
})();
