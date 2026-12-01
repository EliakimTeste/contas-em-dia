export const categories = ['Mercado', 'Refeições', 'Delivery', 'Combustível', 'Moradia', 'Saúde', 'Educação', 'Transporte', 'Lazer', 'Outros', 'A classificar'];
export const food = new Set(categories.slice(0, 3));
export const list = (items, fn = x => x) => items.reduce((total, item) => total + fn(item), 0);
export const localDate = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
};
export function shift(month, amount) {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + amount, 1));
  return date.toISOString().slice(0, 7);
}
export function dueDate(month, day) {
  const [y, m] = month.split('-').map(Number);
  return month + '-' + String(Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, '0');
}
export function part(total, count, index) {
  return Math.floor(total / count) + Number(index < total % count);
}
export function cardMonth(date, close, due) {
  const advance = Number(date.slice(8)) > close ? 1 : 0;
  return shift(date.slice(0, 7), advance + (due <= close ? 1 : 0));
}
export const fresh = () => ({
  version: 1,
  cards: [],
  entries: [],
  payments: [],
});
export const cycleIndex = (start, month) => {
  const [a,b] = start.split('-').map(Number);
  const [c,d] = month.split('-').map(Number);
  return (c-a)*12+d-b;
};
export const paidFor = (db, scope, target, month) => list(db.payments.filter(p => p.scope === scope && p.target === target && p.month === month), p => p.amount);
export const pending = (amount, paid) => Math.max(0, amount - paid);
export const cardPayments = (db, cardId) =>
  list(db.payments.filter(p => p.scope === 'bill' && p.target === cardId), p => p.amount);

export function availableCardLimit(db, card) {
  const snapshot = card.limitSnapshot;
  if (!snapshot) return null;
  const paidSince = cardPayments(db, card.id) - snapshot.paid;
  return Math.min(card.limit, Math.max(0, card.limit - snapshot.used + paidSince));
}

export function recordCardLimit(db, card, limit, available, date) {
  if (!Number.isInteger(available) || available < 0 || available > limit) {
    throw new Error('O limite disponível deve estar entre zero e o limite total.');
  }
  return {...card, limit, limitSnapshot:{used:limit-available,paid:cardPayments(db,card.id),date}};
}
export function balanceForMonth(db, month) {
  return db.monthlyBalances?.[month] ?? (db.account?.date.slice(0,7) === month ? db.account.amount : 0);
}
export function adjustReceivedBalances(previous, next) {
  const changes = new Map();
  for (const [state, direction] of [[previous,-1],[next,1]]) {
    const incomeIds = new Set(state.entries.filter(e=>e.type==='income').map(e=>e.id));
    for (const payment of state.payments) {
      if (payment.scope==='person' || payment.scope==='entry' && incomeIds.has(payment.target)) {
        changes.set(payment.month,(changes.get(payment.month) ?? 0)+direction*payment.amount);
      }
    }
  }
  const monthlyBalances = {...next.monthlyBalances};
  for (const [month, amount] of changes) {
    if (amount) monthlyBalances[month] = balanceForMonth(previous,month)+amount;
  }
  return {...next,monthlyBalances};
}
export function firstBillingMonth(entry) {
  if (entry.type !== 'loan') return entry.first;
  const earliest = shift(entry.date.slice(0,7), 1);
  return entry.first >= earliest ? entry.first : earliest;
}
export function recordBillChanges(previous, next, recordedAt) {
  const affected = new Map();
  const add = (card, month, reason) => {
    const key = card+'/'+month;
    if (!affected.has(key)) affected.set(key,{card,month,reasons:new Set()});
    affected.get(key).reasons.add(reason);
  };
  const beforeEntries = new Map(previous.entries.map(e=>[e.id,e]));
  const afterEntries = new Map(next.entries.map(e=>[e.id,e]));
  for (const id of new Set([...beforeEntries.keys(),...afterEntries.keys()])) {
    const before = beforeEntries.get(id);
    const after = afterEntries.get(id);
    if (JSON.stringify(before)===JSON.stringify(after)) continue;
    const entry = after ?? before;
    const action = !before?'Compra adicionada':!after?'Compra excluída':'Compra alterada';
    for (const item of [before,after]) {
      if (!item?.card) continue;
      for (let index=0; index<item.count; index++) {
        add(item.card,shift(firstBillingMonth(item),index),action+' · '+entry.name);
      }
    }
  }
  const beforeBills = new Map((previous.adjustments??[]).filter(a=>a.scope==='bill').map(a=>[a.target+'/'+a.month,a]));
  const afterBills = new Map((next.adjustments??[]).filter(a=>a.scope==='bill').map(a=>[a.target+'/'+a.month,a]));
  for (const key of new Set([...beforeBills.keys(),...afterBills.keys()])) {
    const before = beforeBills.get(key);
    const after = afterBills.get(key);
    if (JSON.stringify(before)===JSON.stringify(after)) continue;
    const bill = after ?? before;
    const valueChanged = before?.amount!==after?.amount || before?.included!==after?.included;
    add(bill.target,bill.month,valueChanged?'Ajuste manual da fatura':'Vencimento alterado');
  }
  const snapshots = new Map();
  const changes = [];
  for (const item of affected.values()) {
    if (!snapshots.has(item.month)) {
      snapshots.set(item.month,[summarize(previous,item.month).bills,summarize(next,item.month).bills]);
    }
    const [beforeBills,afterBills] = snapshots.get(item.month);
    const before = beforeBills.find(b=>b.id===item.card);
    const after = afterBills.find(b=>b.id===item.card);
    const beforeAmount = before?.amount??0;
    const afterAmount = after?.amount??0;
    if (beforeAmount===afterAmount && before?.date===after?.date && before?.scheduled===after?.scheduled) continue;
    changes.push({
      id:crypto.randomUUID(),recordedAt,month:item.month,card:item.card,
      cardName:after?.name??before?.name??'Cartão',
      before:beforeAmount,after:afterAmount,difference:afterAmount-beforeAmount,
      beforeDate:before?.date??after.date,afterDate:after?.date??before.date,
      reason:[...item.reasons].join(' / '),
    });
  }
  return {...next,billHistory:[...(previous.billHistory??[]),...changes]};
}
export const entryMonths = entry => Math.max(entry.count,
  entry.type==='fixed' ? cycleIndex(entry.first,'2030-12')+1 : 0,
  entry.through ? cycleIndex(entry.first,entry.through)+1 : 0);
const importedFixedKey = entry => entry.type==='fixed' && entry.count===1 && /^planilha-20\d\d-\d\d-fixed-/.test(entry.id)
  ? entry.name.trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR') : null;
function latestImportedFixedMonths(entries, month) {
  const latest = new Map();
  for (const entry of entries) {
    const key = importedFixedKey(entry);
    if (key && (!month || entry.first<=month) && entry.first > (latest.get(key) ?? '')) latest.set(key,entry.first);
  }
  return latest;
}
function occursInMonth(entry, month, index, latest) {
  if (index < 0 || index >= entryMonths(entry) || entryExcluded(entry,month)) return false;
  const lastImport = latest.get(importedFixedKey(entry));
  return !lastImport || entry.first===lastImport;
}
export function entryExcluded(entry, month) {
  return entry.excludedMonths?.includes(month) || (entry.excludedFrom && month>=entry.excludedFrom);
}
export function excludeEntryMonths(db, entry, month, future) {
  const key = future && importedFixedKey(entry);
  const targets = new Set(db.entries.filter(e=>e.id===entry.id || (key && importedFixedKey(e)===key)).map(e=>e.id));
  if (db.payments.some(p=>p.scope!=='bill' && targets.has(p.target) && (future ? p.month>=month : p.month===month))) {
    throw new Error('Há uma baixa no período selecionado. Estorne a baixa antes de excluir o lançamento.');
  }
  return {...db,entries:db.entries.map(e=>{
    if (!targets.has(e.id)) return e;
    if (future) return {...e,excludedFrom:e.excludedFrom && e.excludedFrom<month ? e.excludedFrom : month};
    return {...e,excludedMonths:[...new Set([...(e.excludedMonths ?? []),month])]};
  })};
}
function monthlyRangeEntries(db, entry) {
  const imported = /^planilha-20\d\d-\d\d-/.test(entry.id) && entry.type!=='card';
  const related = db.entries.filter(e=>e.type===entry.type && e.name===entry.name && e.person===entry.person && /^planilha-20\d\d-\d\d-/.test(e.id));
  return imported && new Set(related.map(e=>e.first)).size===related.length ? related : [entry];
}
export function refundLastMonth(db, entry) {
  return monthlyRangeEntries(db,entry).map(e=>{
    let end=shift(firstBillingMonth(e),e.count-1);
    if (e.excludedFrom && e.excludedFrom<=end) end=shift(e.excludedFrom,-1);
    while (end>=firstBillingMonth(e) && entryExcluded(e,end)) end=shift(end,-1);
    return end;
  }).sort().at(-1);
}
export function updateMonthlyRange(db, adjustment, end, mode='both') {
  if (!isMonth(end) || end<adjustment.month) throw new Error('Escolha um mês final igual ou posterior ao mês aberto.');
  if (!['both','amount','date'].includes(mode)) throw new Error('Escolha o que deseja alterar.');
  if (adjustment.scope==='bill') {
    const replacements=[];
    for (let month=adjustment.month; month<=end; month=shift(month,1)) {
      const bill=summarize(db,month).bills.find(b=>b.id===adjustment.target);
      if (!bill) throw new Error('Cartão não encontrado.');
      const previous=(db.adjustments??[]).find(a=>a.scope==='bill'&&a.target===bill.id&&a.month===month);
      replacements.push({...previous,scope:'bill',target:bill.id,month,
        ...(mode!=='date'?{amount:adjustment.amount,included:bill.scheduled}:{}),
        ...(mode!=='amount'?{date:dueDate(month,Number(adjustment.date.slice(8)))}:{})});
    }
    return {...db,adjustments:[...(db.adjustments??[]).filter(a=>a.scope!=='bill'||a.target!==adjustment.target||a.month<adjustment.month||a.month>end),...replacements]};
  }
  const entry = db.entries.find(e=>e.id===adjustment.target);
  if (!entry) throw new Error('Lançamento não encontrado.');
  if (adjustment.scope==='person' && end>adjustment.month && end>refundLastMonth(db,entry)) {
    throw new Error('O período deve terminar até a última parcela prevista do reembolso.');
  }
  const entries = monthlyRangeEntries(db,entry);
  const replacements = [];
  const extensions = new Map();
  for (let month=adjustment.month; month<=end; month=shift(month,1)) {
    const target = entries.filter(e=>e.first<=month).sort((a,b)=>b.first.localeCompare(a.first))[0];
    if (!target || entryExcluded(target,month)) continue;
    if (adjustment.scope==='person' && month>adjustment.month && month>shift(firstBillingMonth(target),target.count-1)) continue;
    if (mode==='date') {
      const data=summarize(db,month);
      if (!(adjustment.scope==='person'?data.receivables:data.rows).some(e=>e.id===target.id)) continue;
    }
    const previous=(db.adjustments??[]).find(a=>a.scope===adjustment.scope&&a.target===target.id&&a.month===month);
    replacements.push({...previous,scope:adjustment.scope,target:target.id,month,
      ...(mode!=='date'?{amount:adjustment.amount}:{}),
      ...(mode!=='amount'?{date:dueDate(month,Number(adjustment.date.slice(8)))}:{})});
    if (adjustment.scope==='entry'&&mode!=='date') extensions.set(target.id,month);
  }
  const keys = new Set(replacements.map(a=>a.scope+'/'+a.target+'/'+a.month));
  return {...db,
    entries:db.entries.map(e=>extensions.has(e.id) ? {...e,through:[e.through??e.first,extensions.get(e.id)].sort().at(-1)} : e),
    adjustments:[...(db.adjustments??[]).filter(a=>!keys.has(a.scope+'/'+a.target+'/'+a.month)),...replacements],
  };
}
export function summarize(db, month) {
  const adjustments = db.adjustments?.filter(a => a.month === month) ?? [];
  const latest = latestImportedFixedMonths(db.entries,month);
  const rows = [];
  for (const e of db.entries) {
    const index = cycleIndex(firstBillingMonth(e), month);
    if (!occursInMonth(e,month,index,latest)) continue;
    const adjustment = adjustments.find(a => a.scope === 'entry' && a.target === e.id);
    const repeats = e.type === 'fixed' || e.type === 'income';
    const amount = adjustment?.amount ?? (repeats ? e.amount : part(e.amount, e.count, index));
    const share = e.type === 'refund' ? amount : e.type === 'card' ? part(e.share, e.count, index) : 0;
    const card = db.cards.find(c => c.id === e.card);
    const date = adjustment?.date ?? dueDate(month, card ? card.due : Number(e.date.slice(8)));
    rows.push({...e, amount, share, date, original: e.date, index, cardName:card?.name, 
      paid: paidFor(db, 'entry', e.id, month),
      repaid: paidFor(db, 'person', e.id, month)});
  }
  const bills = db.cards.map(card => {
    const charges = rows.filter(e => e.card === card.id);
    const scheduled = list(charges, e => e.amount);
    const adjustment = adjustments.find(a => a.scope === 'bill' && a.target === card.id);
    const amount = adjustment?.amount!==undefined ? Math.max(0, adjustment.amount + scheduled - adjustment.included) : scheduled;
    const paid = paidFor(db, 'bill', card.id, month);
    return {...card, charges, scheduled, manual:adjustment?.amount!==undefined, amount, paid, open:pending(amount, paid), date:adjustment?.date ?? dueDate(month, card.due)};
  }).sort((a,b) => a.due-b.due || a.name.localeCompare(b.name));
  const personAdjustments = adjustments.filter(a=>a.scope==='person');
  const receivables = rows.filter(e => e.share > 0 || personAdjustments.some(a=>a.target===e.id)).map(e=>{
    const adjustment = personAdjustments.find(a=>a.target===e.id);
    return adjustment ? {...e,share:adjustment.amount??e.share,date:adjustment.date??e.date} : e;
  });
  for (const adjustment of personAdjustments) {
    if (receivables.some(e=>e.id===adjustment.target)) continue;
    if (adjustment.amount===undefined) continue;
    const entry = db.entries.find(e=>e.id===adjustment.target);
    if (entryExcluded(entry,month)) continue;
    receivables.push({...entry,share:adjustment.amount,date:adjustment.date??dueDate(month,Number(entry.date.slice(8))),index:0,count:1,
      cardName:db.cards.find(c=>c.id===entry.card)?.name,repaid:paidFor(db,'person',entry.id,month)});
  }
  const income = rows.filter(e => e.type === 'income');
  const fixed = rows.filter(e => e.type === 'fixed');
  const loans = db.entries.filter(e => e.type === 'loan' && e.date.startsWith(month));
  const foods = rows.filter(e => e.type === 'card' && food.has(e.category));
  const foodByCategory = [...food].map(category => ({category, amount:list(foods.filter(e => e.category === category), e => e.amount-e.share)}));
  const expectedIn = list(income, e => e.amount) + list(loans, e => e.cash);
  const received = list(income, e => e.paid) + list(loans, e => e.cash);
  const expectedOut = list(bills, e => e.amount) + list(fixed, e => e.amount);
  const expectedRefunds = list(receivables, e => e.share);
  const outstanding = list(bills, e => e.open) + list(fixed, e => pending(e.amount,e.paid));
  const toReceive = list(receivables, e => pending(e.share,e.repaid));
  return {rows,bills,receivables,income,fixed,loans,foodByCategory,expectedIn,received,expectedOut,expectedRefunds,outstanding,toReceive,
    billsOpen:list(bills, e => e.open), incomeOpen:list(income,e=>pending(e.amount,e.paid)), foodTotal:list(foodByCategory,e=>e.amount),
    unclassified:list(rows.filter(e=>e.type==='card'&&e.category==='A classificar'),e=>e.amount-e.share),
    projected:expectedIn+expectedRefunds-expectedOut};
}
export function paymentTarget(db, p) {
  const data = summarize(db,p.month);
  if (p.scope === 'bill') {
    const row = data.bills.find(e => e.id === p.target);
    if (row) return {amount:row.amount, paid:row.paid, title:row.name, date:row.date};
  }
  const row = data.rows.find(e => e.id === p.target);
  if (p.scope === 'person') {
    const receipt = data.receivables.find(e=>e.id===p.target);
    if (receipt) return {amount:receipt.share,paid:receipt.repaid,title:receipt.person,date:receipt.date};
  }
  if (p.scope === 'entry' && row && ['fixed','income'].includes(row.type)) return {amount:row.amount, paid:row.paid, title:row.name, date:row.date};
}
export function removeEntry(db, entry) {
  return {
    ...db,
    entries: db.entries.filter(e => e.id !== entry.id),
    adjustments: (db.adjustments ?? []).filter(a => !['entry','person'].includes(a.scope) || a.target !== entry.id),
  };
}
export function assertPayments(db, previous) {
  for (const p of db.payments) {
    const target = paymentTarget(db,p);
    // A corrected card statement can be lower than payments already recorded.
    if (!target || (p.scope !== 'bill' && target.paid > target.amount)) {
      // An existing inconsistency must not block edits to unrelated records.
      if (previous?.payments.includes(p)) {
        const oldTarget = paymentTarget(previous,p);
        if (oldTarget?.amount === target?.amount && oldTarget?.paid === target?.paid) continue;
      }
      throw new Error('Há uma baixa vinculada. Edite ou estorne a baixa antes de alterar este lançamento.');
    }
  }
}
const idPattern = /^[a-zA-Z0-9_-]{1,100}$/;
const isInt = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
const isText = (s, max) => typeof s === 'string' && s.length <= max;
const isId = s => typeof s === 'string' && idPattern.test(s);
const isMonth = s => typeof s === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(s);
const isDate = s => typeof s === 'string' && /^20\d{2}-\d\d-\d\d$/.test(s) && isMonth(s.slice(0,7)) && Number(s.slice(8)) >= 1 && dueDate(s.slice(0,7),Number(s.slice(8))) === s;
export function validate(db) {
  if (db?.version !== 1 || ![db.cards,db.entries,db.payments].every(Array.isArray)) throw new Error('Arquivo de backup inválido.');
  const value = n => isInt(n,0,100000000);
  const text = (s,max) => isText(s,max) && !!s.trim();
  for (const items of [db.cards,db.entries,db.payments]) {
    if (new Set(items.map(e=>e?.id)).size !== items.length || items.some(e=>!isId(e?.id))) throw new Error('Identificadores de registros inválidos.');
  }
  for (const c of db.cards) {
    if (!(text(c.name,60) && isInt(c.due,1,31) && isInt(c.close,0,31) && value(c.limit))) throw new Error('Confira os dados do cartão.');
    const snapshot = c.limitSnapshot;
    if (snapshot !== undefined && !(snapshot && value(snapshot.used) && isInt(snapshot.paid,0,Number.MAX_SAFE_INTEGER) && isDate(snapshot.date))) {
      throw new Error('Confira a base do limite do cartão.');
    }
  }
  const ids = new Set(db.cards.map(c=>c.id));
  for (const e of db.entries) {
    if (!(text(e.name,120) && ['card','fixed','income','loan','refund'].includes(e.type) && isDate(e.date) && isMonth(e.first) && isInt(e.count,1,120) && isMonth(shift(e.first,e.count-1)) && value(e.amount) && e.amount > 0)) throw new Error('Confira a descrição, o valor, a data e o número de meses.');
    if (['card','loan'].includes(e.type) && !ids.has(e.card)) throw new Error('Selecione um cartão.');
    if (e.type === 'card' && (!categories.includes(e.category) || !isText(e.person,80) || !value(e.share) || e.share > e.amount || (e.share && !e.person.trim()))) throw new Error('Confira a categoria, a pessoa e a parte a receber.');
    if (e.type === 'loan' && (!value(e.cash) || e.cash <= 0 || e.cash > e.amount)) throw new Error('O total cobrado deve ser igual ou maior que o dinheiro recebido.');
    if (e.type === 'refund' && !text(e.person,80)) throw new Error('Informe quem vai reembolsar.');
    if (e.through !== undefined && !isMonth(e.through)) throw new Error('Confira o mês final do lançamento.');
    if ((e.excludedFrom !== undefined && !isMonth(e.excludedFrom)) ||
        (e.excludedMonths !== undefined && (!Array.isArray(e.excludedMonths) || !e.excludedMonths.every(isMonth)))) {
      throw new Error('Confira os meses excluídos do lançamento.');
    }
  }
  for (const p of db.payments) {
    if (!(['bill','entry','person'].includes(p.scope) && isId(p.target) && isMonth(p.month) && isDate(p.date) && value(p.amount) && p.amount > 0 && (p.account === undefined || typeof p.account === 'boolean'))) throw new Error('Confira a data e o valor da baixa.');
  }
  if (db.account != null && !(isDate(db.account.date) && isInt(db.account.amount,-100000000,100000000))) throw new Error('Confira o saldo inicial e a data.');
  if (db.monthlyBalances !== undefined) {
    const balances = db.monthlyBalances;
    if (!balances || typeof balances !== 'object' || Array.isArray(balances) ||
        Object.entries(balances).some(([month, amount]) => !isMonth(month) || !isInt(amount,-100000000,100000000))) {
      throw new Error('Confira os saldos em conta por mês.');
    }
  }
  if (db.adjustments !== undefined && !Array.isArray(db.adjustments)) throw new Error('Valores mensais inválidos.');
  if (db.billHistory !== undefined) {
    if (!Array.isArray(db.billHistory) || new Set(db.billHistory.map(e=>e?.id)).size!==db.billHistory.length || db.billHistory.some(e=>
      !e || !isId(e.id) || !isId(e.card) || !text(e.cardName,60) || !isMonth(e.month) ||
      !isText(e.recordedAt,40) || !Number.isFinite(Date.parse(e.recordedAt)) ||
      !isInt(e.before,0,Number.MAX_SAFE_INTEGER) || !isInt(e.after,0,Number.MAX_SAFE_INTEGER) || e.difference!==e.after-e.before ||
      !isDate(e.beforeDate) || !isDate(e.afterDate) || !text(e.reason,5000))) {
      throw new Error('Histórico de faturas inválido.');
    }
  }
  const keys = new Set();
  for (const a of db.adjustments ?? []) {
    const target = a?.scope === 'bill' ? ids.has(a.target) && (a.amount===undefined || value(a.included))
      : (a?.scope === 'entry' && db.entries.some(e => e.id === a.target && ['fixed','income'].includes(e.type))) ||
        (a?.scope === 'person' && db.entries.some(e=>e.id===a.target && (e.type==='refund' || e.type==='card' && e.person)));
    if (!(target && isMonth(a.month) && (a.amount!==undefined||a.date!==undefined) &&
        (a.date===undefined || isDate(a.date)&&a.date.startsWith(a.month)) &&
        (a.amount===undefined || value(a.amount)))) throw new Error('Confira o valor e a data do mês.');
    const key = a.scope + '/' + a.target + '/' + a.month;
    if (keys.has(key)) throw new Error('O mesmo valor mensal aparece duas vezes.');
    keys.add(key);
  }
  return db;
}
