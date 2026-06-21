// app.js —— 移动记账本前端逻辑（原生 JavaScript，无第三方框架）
// 主要职责：标签页切换、调用后端 REST 接口、渲染列表与统计图表。

// 分类预设（含图标），支出与收入各一套
const CATEGORIES = {
  expense: [
    { name: '餐饮', emoji: '🍚' }, { name: '交通', emoji: '🚌' },
    { name: '购物', emoji: '🛍️' }, { name: '娱乐', emoji: '🎮' },
    { name: '居住', emoji: '🏠' }, { name: '学习', emoji: '📚' },
    { name: '医疗', emoji: '💊' }, { name: '其他', emoji: '📦' },
  ],
  income: [
    { name: '工资', emoji: '💰' }, { name: '兼职', emoji: '🧾' },
    { name: '理财', emoji: '📈' }, { name: '红包', emoji: '🧧' },
    { name: '退款', emoji: '↩️' }, { name: '其他', emoji: '📦' },
  ],
};
// 环形图配色
const PALETTE = ['#00b89c', '#2e8bff', '#ff9f43', '#ee5253', '#a55eea', '#feca57', '#54a0ff', '#8395a7'];

// 当前选中的月份（YYYY-MM）
let currentMonth = new Date().toISOString().slice(0, 7);
let addType = 'expense';     // 记一笔时选中的类型
let addCategory = '餐饮';     // 记一笔时选中的分类

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);
const yuan = (n) => Number(n).toFixed(2);

// ---- 网络请求封装 ----
async function api(method, path, body) {
  const opt = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) opt.body = JSON.stringify(body);
  const res = await fetch(path, opt);
  return res.json();
}

// ---- 标签页切换 ----
function switchTab(name) {
  $$('.page').forEach((p) => (p.hidden = p.dataset.page !== name));
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  if (name === 'home') loadHome();
  if (name === 'detail') loadDetail(currentFilter);
  if (name === 'stat') loadStat();
}

// ---- 首页 ----
async function loadHome() {
  const s = await api('GET', `/api/summary?month=${currentMonth}`);
  $('#ovBalance').textContent = yuan(s.balance);
  $('#ovIncome').textContent = yuan(s.income);
  $('#ovExpense').textContent = yuan(s.expense);
  drawDonut(s.byCategory);

  const list = await api('GET', '/api/records');
  renderRecords($('#recentList'), list.slice(0, 5), false);
}

// 用 Canvas 绘制支出分类环形图
function drawDonut(data) {
  const canvas = $('#donut');
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 220, 220);
  const legend = $('#legend');
  legend.innerHTML = '';

  const total = data.reduce((sum, d) => sum + d.total, 0);
  $('#chartEmpty').hidden = total > 0;
  $('.chart-wrap').style.display = total > 0 ? 'flex' : 'none';
  if (total === 0) return;

  const cx = 110, cy = 110, r = 88, inner = 56;
  let start = -Math.PI / 2;
  data.forEach((d, i) => {
    const angle = (d.total / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, start, start + angle);
    ctx.closePath();
    ctx.fillStyle = PALETTE[i % PALETTE.length];
    ctx.fill();
    start += angle;

    const li = document.createElement('li');
    li.innerHTML = `<span class="swatch" style="background:${PALETTE[i % PALETTE.length]}"></span>
      ${d.category}<span class="pct">${((d.total / total) * 100).toFixed(0)}%</span>`;
    legend.appendChild(li);
  });
  // 挖空中心形成环形
  ctx.beginPath();
  ctx.arc(cx, cy, inner, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  // 中心文字
  ctx.fillStyle = '#1f2d3d';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('¥' + total.toFixed(0), cx, cy - 2);
  ctx.fillStyle = '#8a96a3';
  ctx.font = '11px sans-serif';
  ctx.fillText('总支出', cx, cy + 16);
}

// 渲染流水列表；canDelete 控制是否显示删除按钮
function renderRecords(ul, records, canDelete) {
  ul.innerHTML = '';
  const findEmoji = (type, cat) =>
    (CATEGORIES[type].find((c) => c.name === cat) || { emoji: '📦' }).emoji;
  records.forEach((r) => {
    const li = document.createElement('li');
    const sign = r.type === 'income' ? '+' : '-';
    li.innerHTML = `
      <div class="rec-icon">${findEmoji(r.type, r.category)}</div>
      <div class="rec-main">
        <div class="rec-cat">${r.category}</div>
        ${r.note ? `<div class="rec-note">${r.note}</div>` : ''}
      </div>
      <div class="rec-amount ${r.type}">${sign}${yuan(r.amount)}</div>
      <div class="rec-date">${r.happen_date.slice(5)}</div>
      ${canDelete ? `<button class="del" data-id="${r.id}">🗑</button>` : ''}`;
    ul.appendChild(li);
  });
  if (canDelete) {
    ul.querySelectorAll('.del').forEach((btn) =>
      btn.addEventListener('click', async () => {
        await api('DELETE', `/api/records/${btn.dataset.id}`);
        loadDetail(currentFilter);
      })
    );
  }
}

// ---- 明细 ----
let currentFilter = 'all';
async function loadDetail(filter) {
  currentFilter = filter;
  const q = filter === 'all' ? '' : `?type=${filter}`;
  const list = await api('GET', `/api/records${q}`);
  $('#detailEmpty').hidden = list.length > 0;
  renderRecords($('#detailList'), list, true);
}

// ---- 统计：支出排行 ----
async function loadStat() {
  const s = await api('GET', `/api/summary?month=${currentMonth}`);
  const ul = $('#rankList');
  ul.innerHTML = '';
  $('#rankEmpty').hidden = s.byCategory.length > 0;
  const max = Math.max(1, ...s.byCategory.map((c) => c.total));
  s.byCategory.forEach((c) => {
    const li = document.createElement('li');
    li.innerHTML = `
      <div class="rank-head"><span>${c.category}</span><span>¥${yuan(c.total)}</span></div>
      <div class="rank-bar"><div style="width:${(c.total / max) * 100}%"></div></div>`;
    ul.appendChild(li);
  });
}

// ---- 记一笔表单 ----
function renderCatGrid() {
  const grid = $('#catGrid');
  grid.innerHTML = '';
  CATEGORIES[addType].forEach((c, i) => {
    const div = document.createElement('div');
    div.className = 'cat-chip' + (c.name === addCategory ? ' active' : '');
    div.innerHTML = `<span class="emoji">${c.emoji}</span>${c.name}`;
    div.addEventListener('click', () => {
      addCategory = c.name;
      renderCatGrid();
    });
    grid.appendChild(div);
  });
}

async function saveRecord() {
  const amount = parseFloat($('#amount').value);
  const tip = $('#formTip');
  if (!(amount > 0)) {
    tip.textContent = '请输入大于 0 的金额';
    tip.className = 'form-tip err';
    return;
  }
  const body = {
    type: addType,
    category: addCategory,
    amount,
    note: $('#note').value.trim(),
    happen_date: $('#happenDate').value,
  };
  const res = await api('POST', '/api/records', body);
  if (res.error) {
    tip.textContent = res.error;
    tip.className = 'form-tip err';
    return;
  }
  tip.textContent = '✓ 已保存';
  tip.className = 'form-tip ok';
  $('#amount').value = '';
  $('#note').value = '';
  setTimeout(() => switchTab('home'), 600);
}

// ---- 初始化 ----
function init() {
  const today = new Date().toISOString().slice(0, 10);
  $('#happenDate').value = today;
  $('#monthPicker').value = currentMonth;

  // 标签栏点击
  $$('.tab').forEach((t) =>
    t.addEventListener('click', () => !t.disabled && switchTab(t.dataset.tab))
  );
  // 月份切换
  $('#monthPicker').addEventListener('change', (e) => {
    currentMonth = e.target.value;
    loadHome();
  });
  // 收入/支出切换
  $('#typeSeg').querySelectorAll('.seg-btn').forEach((b) =>
    b.addEventListener('click', () => {
      $$('#typeSeg .seg-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      addType = b.dataset.type;
      addCategory = CATEGORIES[addType][0].name;
      renderCatGrid();
    })
  );
  // 分类网格
  renderCatGrid();
  // 保存按钮
  $('#saveBtn').addEventListener('click', saveRecord);
  // 明细筛选
  $('#filterBar').querySelectorAll('.filter-btn').forEach((b) =>
    b.addEventListener('click', () => {
      $$('#filterBar .filter-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      loadDetail(b.dataset.filter);
    })
  );

  loadHome();
}

document.addEventListener('DOMContentLoaded', init);
