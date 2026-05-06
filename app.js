const STORAGE_KEY = "exam-bank-progress-v2";
const IMPORT_DB = "exam-bank-imports-v1";
const IMPORT_STORE = "banks";

const state = {
  banks: [],
  activeBank: null,
  activeList: [],
  currentIndex: 0,
  selected: new Set(),
  submitted: false,
  order: "sequence",
  progress: {},
};

const els = {
  shelfPage: document.querySelector("#shelfPage"),
  practicePage: document.querySelector("#practicePage"),
  shelfMeta: document.querySelector("#shelfMeta"),
  shelfGrid: document.querySelector("#shelfGrid"),
  emptyShelf: document.querySelector("#emptyShelf"),
  importName: document.querySelector("#importName"),
  pdfInput: document.querySelector("#pdfInput"),
  importStatus: document.querySelector("#importStatus"),
  backShelfBtn: document.querySelector("#backShelfBtn"),
  activeBankTitle: document.querySelector("#activeBankTitle"),
  bankMeta: document.querySelector("#bankMeta"),
  typeFilter: document.querySelector("#typeFilter"),
  modeFilter: document.querySelector("#modeFilter"),
  startBtn: document.querySelector("#startBtn"),
  resetBtn: document.querySelector("#resetBtn"),
  doneCount: document.querySelector("#doneCount"),
  accuracyRate: document.querySelector("#accuracyRate"),
  wrongCount: document.querySelector("#wrongCount"),
  favoriteCount: document.querySelector("#favoriteCount"),
  questionScope: document.querySelector("#questionScope"),
  questionTitle: document.querySelector("#questionTitle"),
  toggleAnswerBtn: document.querySelector("#toggleAnswerBtn"),
  favoriteBtn: document.querySelector("#favoriteBtn"),
  progressFill: document.querySelector("#progressFill"),
  progressText: document.querySelector("#progressText"),
  emptyState: document.querySelector("#emptyState"),
  questionView: document.querySelector("#questionView"),
  caseBox: document.querySelector("#caseBox"),
  stem: document.querySelector("#stem"),
  options: document.querySelector("#options"),
  answerBox: document.querySelector("#answerBox"),
  prevBtn: document.querySelector("#prevBtn"),
  nextBtn: document.querySelector("#nextBtn"),
  clearBtn: document.querySelector("#clearBtn"),
  submitBtn: document.querySelector("#submitBtn"),
};

function defaultBankProgress() {
  return {
    answered: {},
    wrong: {},
    favorites: {},
    session: {
      started: false,
      type: "all",
      mode: "all",
      order: "sequence",
      activeIds: [],
      currentIndex: 0,
      pending: {},
      updatedAt: null,
    },
  };
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    state.progress = raw ? JSON.parse(raw) : {};
  } catch {
    state.progress = {};
    localStorage.removeItem(STORAGE_KEY);
  }
}

function saveProgress() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
}

function ensureProgress(bankId) {
  if (!state.progress[bankId]) {
    state.progress[bankId] = defaultBankProgress();
  }
  const current = state.progress[bankId];
  state.progress[bankId] = {
    ...defaultBankProgress(),
    ...current,
    session: {
      ...defaultBankProgress().session,
      ...(current.session || {}),
      pending: (current.session && current.session.pending) || {},
    },
  };
  return state.progress[bankId];
}

function openImportDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IMPORT_DB, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(IMPORT_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getBanks() {
  const db = await openImportDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IMPORT_STORE, "readonly");
    const request = tx.objectStore(IMPORT_STORE).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

async function putBank(bank) {
  const db = await openImportDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IMPORT_STORE, "readwrite");
    tx.objectStore(IMPORT_STORE).put(bank);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function deleteBank(id) {
  const db = await openImportDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IMPORT_STORE, "readwrite");
    tx.objectStore(IMPORT_STORE).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

function questionKey(question) {
  return question.id || String(question.globalId);
}

function answerToArray(answer) {
  return String(answer || "")
    .split("")
    .filter(Boolean)
    .sort();
}

function formatType(type) {
  return {
    single: "单选题",
    multi: "多选题",
    judge: "判断题",
  }[type] || type;
}

function typeCounts(questions) {
  return {
    single: questions.filter((q) => q.type === "single").length,
    multi: questions.filter((q) => q.type === "multi").length,
    judge: questions.filter((q) => q.type === "judge").length,
  };
}

function shuffle(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function setImportStatus(message, kind = "") {
  els.importStatus.textContent = message;
  els.importStatus.classList.remove("error", "success");
  if (kind) els.importStatus.classList.add(kind);
}

function renderShelf() {
  const totalQuestions = state.banks.reduce((sum, bank) => sum + bank.questions.length, 0);
  els.shelfMeta.textContent = state.banks.length
    ? `${state.banks.length} 本题库，${totalQuestions} 道题。导入内容会保存在本机。`
    : "导入 PDF 后会出现在这里，下次打开也会保留。";
  els.emptyShelf.classList.toggle("hidden", state.banks.length > 0);
  els.shelfGrid.innerHTML = "";

  state.banks
    .slice()
    .sort((a, b) => (b.importedAt || 0) - (a.importedAt || 0))
    .forEach((bank) => {
      const progress = ensureProgress(bank.id);
      const counts = typeCounts(bank.questions);
      const answered = Object.values(progress.answered);
      const correct = answered.filter((item) => item.correct).length;
      const accuracy = answered.length ? Math.round((correct / answered.length) * 100) : 0;

      const card = document.createElement("article");
      card.className = "shelf-card";
      card.innerHTML = `
        <button class="book-open" type="button" aria-label="打开 ${escapeHtml(bank.name)}">
          <span class="book-icon">题</span>
          <strong>${escapeHtml(bank.name)}</strong>
          <span>${escapeHtml(bank.fileName || "PDF 题库")}</span>
        </button>
        <div class="book-stats">
          <span>${bank.questions.length} 题</span>
          <span>已做 ${answered.length}</span>
          <span>正确率 ${accuracy}%</span>
        </div>
        <div class="book-tags">
          <span>单选 ${counts.single}</span>
          <span>多选 ${counts.multi}</span>
          <span>判断 ${counts.judge}</span>
        </div>
        <div class="book-actions">
          <button type="button" data-action="open">开始刷题</button>
          <button type="button" data-action="delete">删除</button>
        </div>
      `;
      card.querySelector(".book-open").addEventListener("click", () => openBank(bank.id));
      card.querySelector('[data-action="open"]').addEventListener("click", () => openBank(bank.id));
      card.querySelector('[data-action="delete"]').addEventListener("click", () => removeBank(bank.id));
      els.shelfGrid.append(card);
    });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function makeImportedQuestionId(bankId, question, index) {
  return `import:${bankId}:${question.id || index}`;
}

async function importPdfFile(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    setImportStatus("请选择 PDF 文件。", "error");
    return;
  }
  if (location.protocol === "file:") {
    setImportStatus("PDF 导入需要运行 exe 后使用，直接打开 HTML 不能导入。", "error");
    els.pdfInput.value = "";
    return;
  }

  const sourceName = (els.importName.value || file.name.replace(/\.pdf$/i, "")).trim();
  setImportStatus(`正在导入：${file.name}...`);
  els.pdfInput.disabled = true;

  try {
    const response = await fetch(`/api/import-pdf?source=${encodeURIComponent(sourceName)}`, {
      method: "POST",
      headers: { "Content-Type": "application/pdf" },
      body: file,
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "导入失败");
    }
    if (!result.questions || !result.questions.length) {
      throw new Error("没有识别到题目。PDF 需要包含题型、选项、【答案】等文本。");
    }

    const bankId = `bank-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const bank = {
      id: bankId,
      name: sourceName,
      fileName: file.name,
      importedAt: Date.now(),
      metadata: result.metadata || {},
      questions: result.questions.map((question, index) => ({
        ...question,
        id: makeImportedQuestionId(bankId, question, index),
        source: sourceName,
        imported: true,
      })),
    };

    await putBank(bank);
    state.banks.push(bank);
    ensureProgress(bank.id);
    saveProgress();
    renderShelf();
    setImportStatus(`导入成功：${sourceName}，${bank.questions.length} 题。`, "success");
  } catch (error) {
    setImportStatus(error.message || "导入失败。", "error");
  } finally {
    els.pdfInput.value = "";
    els.pdfInput.disabled = false;
  }
}

async function removeBank(bankId) {
  const bank = state.banks.find((item) => item.id === bankId);
  if (!bank) return;
  const ok = window.confirm(`确定删除题库“${bank.name}”？题库和本题库刷题记录都会删除。`);
  if (!ok) return;
  await deleteBank(bankId);
  state.banks = state.banks.filter((item) => item.id !== bankId);
  delete state.progress[bankId];
  saveProgress();
  if (state.activeBank && state.activeBank.id === bankId) {
    showShelf();
  }
  renderShelf();
  setImportStatus(`已删除：${bank.name}`, "success");
}

function showShelf() {
  state.activeBank = null;
  state.activeList = [];
  state.currentIndex = 0;
  state.selected = new Set();
  state.submitted = false;
  els.practicePage.classList.add("hidden");
  els.shelfPage.classList.remove("hidden");
  renderShelf();
}

function showPractice() {
  els.shelfPage.classList.add("hidden");
  els.practicePage.classList.remove("hidden");
}

function openBank(bankId) {
  const bank = state.banks.find((item) => item.id === bankId);
  if (!bank) return;
  state.activeBank = bank;
  ensureProgress(bank.id);
  els.activeBankTitle.textContent = bank.name;
  els.bankMeta.textContent = `${bank.questions.length} 题 · ${bank.fileName || "PDF 题库"}`;
  showPractice();
  restoreSession();
  updateStats();
}

function activeProgress() {
  if (!state.activeBank) return defaultBankProgress();
  return ensureProgress(state.activeBank.id);
}

function getFilteredQuestions() {
  if (!state.activeBank) return [];
  const progress = activeProgress();
  const type = els.typeFilter.value;
  const mode = els.modeFilter.value;
  return state.activeBank.questions.filter((question) => {
    const key = questionKey(question);
    if (type !== "all" && question.type !== type) return false;
    if (mode === "wrong" && !progress.wrong[key]) return false;
    if (mode === "favorite" && !progress.favorites[key]) return false;
    if (mode === "unseen" && progress.answered[key]) return false;
    return true;
  });
}

function setOrder(order) {
  state.order = order || "sequence";
  document.querySelectorAll("[data-order]").forEach((button) => {
    button.classList.toggle("active", button.dataset.order === state.order);
  });
}

function findQuestionById(id) {
  if (!state.activeBank) return null;
  return state.activeBank.questions.find((question) => questionKey(question) === id) || null;
}

function saveCurrentSession() {
  if (!state.activeBank) return;
  const progress = activeProgress();
  const question = currentQuestion();
  progress.session.started = state.activeList.length > 0;
  progress.session.type = els.typeFilter.value;
  progress.session.mode = els.modeFilter.value;
  progress.session.order = state.order;
  progress.session.activeIds = state.activeList.map(questionKey);
  progress.session.currentIndex = state.currentIndex;
  progress.session.updatedAt = Date.now();

  if (question && !state.submitted) {
    const key = questionKey(question);
    if (state.selected.size) {
      progress.session.pending[key] = [...state.selected];
    } else {
      delete progress.session.pending[key];
    }
  }
  saveProgress();
}

function restoreSession() {
  if (!state.activeBank) return false;
  const progress = activeProgress();
  const session = progress.session;
  els.typeFilter.value = session.type || "all";
  els.modeFilter.value = session.mode || "all";
  setOrder(session.order || "sequence");

  let restoredList = (session.activeIds || []).map(findQuestionById).filter(Boolean);
  if (!session.started || !restoredList.length) {
    restoredList = getFilteredQuestions();
    if (state.order === "random") restoredList = shuffle(restoredList);
  }

  state.activeList = restoredList;
  state.currentIndex = Math.min(
    Math.max(Number(session.currentIndex) || 0, 0),
    Math.max(restoredList.length - 1, 0)
  );
  renderQuestion();
  return true;
}

function updateStats() {
  const progress = activeProgress();
  const answered = Object.values(progress.answered);
  const done = answered.length;
  const correct = answered.filter((item) => item.correct).length;
  els.doneCount.textContent = String(done);
  els.accuracyRate.textContent = done ? `${Math.round((correct / done) * 100)}%` : "0%";
  els.wrongCount.textContent = String(Object.keys(progress.wrong).length);
  els.favoriteCount.textContent = String(Object.keys(progress.favorites).length);
}

function updateProgressBar() {
  const total = state.activeList.length;
  const current = total ? state.currentIndex + 1 : 0;
  els.progressText.textContent = `${current} / ${total}`;
  els.progressFill.style.width = total ? `${(current / total) * 100}%` : "0%";
}

function currentQuestion() {
  return state.activeList[state.currentIndex] || null;
}

function setButtonState() {
  const question = currentQuestion();
  const hasQuestion = Boolean(question);
  els.prevBtn.disabled = !hasQuestion || state.currentIndex === 0;
  els.nextBtn.disabled = !hasQuestion || state.currentIndex >= state.activeList.length - 1;
  els.clearBtn.disabled = !hasQuestion || state.submitted || state.selected.size === 0;
  els.submitBtn.disabled = !hasQuestion || state.submitted || state.selected.size === 0;
  els.toggleAnswerBtn.disabled = !hasQuestion;
  els.favoriteBtn.disabled = !hasQuestion;
}

function restoreSelection(question) {
  const progress = activeProgress();
  const key = questionKey(question);
  const saved = progress.answered[key];
  state.selected = new Set();
  state.submitted = false;
  if (saved) {
    state.selected = new Set(saved.selected || []);
    state.submitted = true;
  } else if (progress.session.pending[key]) {
    state.selected = new Set(progress.session.pending[key] || []);
  }
}

function renderQuestion() {
  const question = currentQuestion();
  updateProgressBar();
  updateStats();

  if (!question) {
    els.emptyState.classList.remove("hidden");
    els.questionView.classList.add("hidden");
    els.questionTitle.textContent = "没有符合条件的题目";
    els.questionScope.textContent = "请调整筛选条件";
    els.toggleAnswerBtn.textContent = "显示答案";
    setButtonState();
    return;
  }

  restoreSelection(question);
  const progress = activeProgress();
  const key = questionKey(question);
  els.emptyState.classList.add("hidden");
  els.questionView.classList.remove("hidden");
  els.questionScope.textContent = `${formatType(question.type)} · ${question.section || "练习"}`;
  els.questionTitle.textContent = `第 ${state.currentIndex + 1} 题 / 共 ${state.activeList.length} 题`;
  els.favoriteBtn.textContent = progress.favorites[key] ? "已收藏" : "收藏";
  els.toggleAnswerBtn.textContent = state.submitted ? "隐藏答案" : "显示答案";

  if (question.caseMaterial) {
    els.caseBox.textContent = `${question.caseTitle ? question.caseTitle + "\n" : ""}${question.caseMaterial}`;
    els.caseBox.classList.remove("hidden");
  } else {
    els.caseBox.classList.add("hidden");
    els.caseBox.textContent = "";
  }

  els.stem.textContent = question.stem || "题干缺失";
  els.options.innerHTML = "";
  question.options.forEach((option) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "option";
    button.dataset.key = option.key;
    button.innerHTML = `<span class="option-key">${escapeHtml(option.key)}</span><span class="option-text"></span>`;
    button.querySelector(".option-text").textContent = option.text;
    button.addEventListener("click", () => chooseOption(option.key));
    els.options.append(button);
  });

  renderOptionState();
  renderAnswerBox(false);
  setButtonState();
}

function renderOptionState() {
  const question = currentQuestion();
  if (!question) return;
  const correctAnswers = new Set(answerToArray(question.answer));
  els.options.querySelectorAll(".option").forEach((button) => {
    const key = button.dataset.key;
    button.classList.toggle("selected", state.selected.has(key));
    button.classList.remove("correct", "wrong");
    button.disabled = state.submitted;
    if (state.submitted) {
      if (correctAnswers.has(key)) button.classList.add("correct");
      if (state.selected.has(key) && !correctAnswers.has(key)) button.classList.add("wrong");
    }
  });
}

function renderAnswerBox(forceShow = false) {
  const question = currentQuestion();
  if (!question) return;
  const shouldShow = forceShow || state.submitted;
  els.answerBox.classList.toggle("hidden", !shouldShow);
  if (!shouldShow) {
    els.answerBox.innerHTML = "";
    return;
  }

  const selected = answerToArray([...state.selected].join(""));
  const correct = answerToArray(question.answer);
  const isCorrect = selected.join("") === correct.join("");
  const resultClass = isCorrect ? "result-ok" : "result-bad";
  const resultText = state.submitted ? (isCorrect ? "回答正确" : "回答错误") : "参考答案";
  els.answerBox.innerHTML = `
    <div><strong class="${resultClass}">${resultText}</strong><span>答案：${correct.join("")}</span></div>
    <p>${escapeHtml(question.explanation || "暂无解析。")}</p>
  `;
}

function chooseOption(key) {
  const question = currentQuestion();
  if (!question || state.submitted) return;
  if (question.type === "multi") {
    if (state.selected.has(key)) state.selected.delete(key);
    else state.selected.add(key);
  } else {
    state.selected = new Set([key]);
  }
  renderOptionState();
  setButtonState();
  saveCurrentSession();
}

function submitAnswer() {
  const question = currentQuestion();
  if (!question || state.selected.size === 0) return;
  const progress = activeProgress();
  const key = questionKey(question);
  const selected = answerToArray([...state.selected].join(""));
  const correct = answerToArray(question.answer);
  const isCorrect = selected.join("") === correct.join("");
  progress.answered[key] = {
    selected,
    correct: isCorrect,
    updatedAt: Date.now(),
  };
  if (isCorrect) delete progress.wrong[key];
  else progress.wrong[key] = true;
  delete progress.session.pending[key];
  state.submitted = true;
  saveCurrentSession();
  renderOptionState();
  renderAnswerBox(true);
  updateStats();
  setButtonState();
}

function startPractice() {
  const progress = activeProgress();
  const filtered = getFilteredQuestions();
  state.activeList = state.order === "random" ? shuffle(filtered) : filtered;
  state.currentIndex = 0;
  progress.session.pending = {};
  renderQuestion();
  saveCurrentSession();
}

function move(delta) {
  const next = state.currentIndex + delta;
  if (next < 0 || next >= state.activeList.length) return;
  saveCurrentSession();
  state.currentIndex = next;
  renderQuestion();
  saveCurrentSession();
}

function toggleFavorite() {
  const question = currentQuestion();
  if (!question) return;
  const progress = activeProgress();
  const key = questionKey(question);
  if (progress.favorites[key]) delete progress.favorites[key];
  else progress.favorites[key] = true;
  saveCurrentSession();
  updateStats();
  els.favoriteBtn.textContent = progress.favorites[key] ? "已收藏" : "收藏";
}

function resetProgress() {
  if (!state.activeBank) return;
  const ok = window.confirm(`确定清空“${state.activeBank.name}”的已做、错题和收藏记录？`);
  if (!ok) return;
  state.progress[state.activeBank.id] = defaultBankProgress();
  saveProgress();
  state.selected = new Set();
  state.submitted = false;
  startPractice();
}

function clearSelection() {
  const question = currentQuestion();
  const progress = activeProgress();
  state.selected = new Set();
  if (question) delete progress.session.pending[questionKey(question)];
  renderOptionState();
  setButtonState();
  saveCurrentSession();
}

function toggleAnswer() {
  const isHidden = els.answerBox.classList.contains("hidden");
  renderAnswerBox(isHidden);
  els.toggleAnswerBtn.textContent = isHidden ? "隐藏答案" : "显示答案";
}

function bindEvents() {
  els.pdfInput.addEventListener("change", () => importPdfFile(els.pdfInput.files[0]));
  els.backShelfBtn.addEventListener("click", showShelf);
  els.startBtn.addEventListener("click", startPractice);
  els.resetBtn.addEventListener("click", resetProgress);
  els.submitBtn.addEventListener("click", submitAnswer);
  els.prevBtn.addEventListener("click", () => move(-1));
  els.nextBtn.addEventListener("click", () => move(1));
  els.clearBtn.addEventListener("click", clearSelection);
  els.favoriteBtn.addEventListener("click", toggleFavorite);
  els.toggleAnswerBtn.addEventListener("click", toggleAnswer);
  document.querySelectorAll("[data-order]").forEach((button) => {
    button.addEventListener("click", () => {
      setOrder(button.dataset.order);
      saveCurrentSession();
    });
  });
  [els.typeFilter, els.modeFilter].forEach((select) => {
    select.addEventListener("change", () => {
      els.questionScope.textContent = `当前筛选 ${getFilteredQuestions().length} 题`;
      saveCurrentSession();
    });
  });
}

async function init() {
  loadProgress();
  bindEvents();
  state.banks = await getBanks();
  state.banks.forEach((bank) => ensureProgress(bank.id));
  saveProgress();
  renderShelf();
}

init();
