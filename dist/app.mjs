import {categories, fresh, localDate, shift, dueDate, cardMonth, summarize, paymentTarget, pending, validate, assertPayments, list, firstBillingMonth, cycleIndex, removeEntry, balanceForMonth, availableCardLimit, recordCardLimit, entryMonths, updateMonthlyRange, entryExcluded, excludeEntryMonths, refundLastMonth} from './model.mjs?v=historico-faturas-1';

const icons = {
  mark:'<path d="M3 17V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="m8 12 3 3 5-6"/>',
  home:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  card:'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20m-15 5h3"/>',
  list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  people:'<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2m2-14a3 3 0 0 1 0 6m4 8v-2a4 4 0 0 0-3-4"/>',
  settings:'<path d="M4 6h16M4 12h16M4 18h16"/><path d="M8 4v4m8 2v4m-6 2v4"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  prev:'<path d="m15 18-6-6 6-6"/>',
  next:'<path d="m9 18 6-6-6-6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  food:'<path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v18m12-18c-3 2-5 5-5 9h5m0-9v18"/>',
  arrow:'<path d="M5 16 16 5m-1 0h5v5M5 11v7a1 1 0 0 0 1 1h7"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  edit:'<path d="m4 16-1 5 5-1L20 8l-4-4L4 16Zm10-10 4 4"/>',
  history:'<path d="M3 12a9 9 0 1 1 3 7m-3-2v-5h5m4-5v5l3 2"/>',
};
const icon = key => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[key]+'</svg>';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const currency = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const money = n => currency.format(n / 100);
const dateLabel = date => date.split('-').reverse().join('/');
const monthLabel = m => new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T12:00Z'));
const key = 'contas-em-dia-github-v1';
let month = localDate().slice(0,7);
let db = fresh();
let revision = null;
let startupError = 'Carregando os dados salvos no site…';
let browserBackup = null;
try {
  const raw = localStorage.getItem(key);
  if (raw) browserBackup = validate(JSON.parse(raw));
} catch {}
const pageNames = [['painel','Meu mês','home'],['cartoes','Cartões','card'],['limites','Limites','card'],['lancamentos','Lançamentos','list'],['pessoas','Pessoas','people'],['configuracoes','Configurações','settings']];
const types = {card:'Compra ou parcela no cartão',fixed:'Conta fixa',income:'Salário, benefício ou outra entrada',refund:'Reembolso de pessoa',loan:'Dinheiro no cartão'};
const page = () => {
  const name = location.hash.slice(1);
  return pageNames.some(p=>p[0]===name) ? name : 'painel';
};
const filters = {query:'',type:'',personMode:'open',billMode:'all',historyCard:''};
let saveForm;
let deleting;
let timer;
let saving = false;
function toast(message) {
  clearTimeout(timer);
  $('toast').textContent = message;
  timer = setTimeout(()=>$('toast').textContent='',3500);
}
async function dataRequest(options) {
  const response = await fetch('/api/dados',options);
  const result = await response.json().catch(()=>({}));
  if (!response.ok || !Number.isSafeInteger(result.revision)) {
    throw new Error(result.error || 'Não foi possível conectar ao banco do site.');
  }
  return result;
}
async function loadData() {
  try {
    const state = await dataRequest();
    const hasBrowserData = browserBackup && JSON.stringify(browserBackup)!==JSON.stringify(fresh());
    db = state.data ? validate(state.data) : fresh();
    revision = state.revision;
    startupError = '';
    if (!state.data && hasBrowserData) {
      await commit(browserBackup,'Registros deste navegador salvos no site.',true);
    }
  } catch (error) {
    revision = null;
    startupError = error.message || 'Não foi possível carregar os dados do site.';
  }
  render();
}
async function commit(next, message, restoring = false) {
  if (revision === null) throw new Error(startupError);
  validate(next);
  assertPayments(next, restoring ? undefined : db);
  const saved = await dataRequest({
    method:'PUT',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision,data:next,restoring}),
  });
  revision = saved.revision;
  db = saved.data ? validate(saved.data) : next;
  startupError = '';
  render();
  toast(message);
}
function button(label, action, id='', glyph='', css='', extra='') {
  return '<button type="button" class="button '+css+'" data-action="'+action+'" data-id="'+esc(id)+'" '+extra+'>'+ (glyph ? icon(glyph) : '')+esc(label)+'</button>';
}
function iconButton(label, action, id, glyph, extra='') {
  return '<button type="button" class="icon-button" data-action="'+action+'" data-id="'+esc(id)+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" '+extra+'>'+icon(glyph)+'</button>';
}
const intro = (eyebrow,title,desc,action='') => '<div class="intro"><div><p class="eyebrow">'+eyebrow+'</p><h1>'+title+'</h1><p>'+desc+'</p></div>'+action+'</div>';
const panel = (title,desc,body,action='') => '<section class="panel"><div class="section-title"><div><h2>'+title+'</h2>'+(desc?'<p>'+desc+'</p>':'')+'</div>'+action+'</div>'+body+'</section>';
const empty = msg => '<div class="empty">'+msg+'</div>';
const table = (heads,rows,footer='') => '<div class="table-wrap"><table class="data"><thead><tr>'+heads.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody>'+footer+'</table></div>';
const byDate = (a,b) => a.date.localeCompare(b.date);
const isSettled = row => !row.open && row.paid > 0;
const byPayment = (a,b) => Number(isSettled(a))-Number(isSettled(b)) || byDate(a,b);
const paymentRowClass = row => isSettled(row)?'payment-done':row.open && row.date<localDate()?'payment-late':'payment-wait';
function monthlyTable(heads, rows, totals, emptyMessage) {
  const body = rows.length ? rows : ['<tr><td colspan="5">'+empty(emptyMessage)+'</td></tr>'];
  const footer = '<tfoot>'+totals.map(([label, amount])=>
    '<tr><th scope="row" colspan="2">'+label+'</th><td class="num">'+money(amount)+'</td><td colspan="2"></td></tr>'
  ).join('')+'</tfoot>';
  return table(heads,body,footer);
}
const badge = (open,date,done='Pago') => '<span class="badge '+(open?(date<localDate()?'late':'wait'):'')+'">'+(open?(date<localDate()?'Vencido':'Em aberto'):done)+'</span>';
const paymentAttr = (scope,m=month) => 'data-scope="'+scope+'" data-month="'+m+'"';
function paymentButtons(scope,id,open,paid,done='Dar baixa') {
  return '<div class="row-actions">'+(open?button(done,'pay',id,'check','',paymentAttr(scope)):'')+
    (paid?iconButton('Ver ou editar baixas','history',id,'history',paymentAttr(scope)):'')+'</div>';
}
function monthlyValue(amount, action, id, label, hasValue = true) {
  return '<button type="button" class="cell-value" data-action="'+action+'" data-id="'+esc(id)+'" aria-label="'+esc(label)+'">'+
    (hasValue ? money(amount) : 'Inserir valor')+icon('edit')+'</button>';
}
function billTable(bills, showDetails = false) {
  const rows = [...bills].sort(byPayment).map(b=>{
    const hasValue = b.manual || b.amount > 0;
    const status = b.amount || b.paid ? badge(b.open,b.date) : '<span class="badge wait">'+(hasValue?'Sem cobrança':'Sem valor')+'</span>';
    const overpaid = pending(b.paid,b.amount);
    const detail = overpaid ? '<small>Pago a mais '+money(overpaid)+'</small>'
      : b.open&&b.paid ? '<small>Restam '+money(b.open)+'</small>' : '';
    return '<tr class="'+paymentRowClass(b)+'"><td><strong>'+esc(b.name)+'</strong>'+(b.scheduled?'<small>Parcelas registradas '+money(b.scheduled)+'</small>':'')+
      '</td><td>'+dateLabel(b.date)+'</td><td>'+monthlyValue(b.amount,'edit-bill',b.id,'Editar fatura de '+b.name,hasValue)+'</td><td>'+status+
      detail+'</td><td><div class="row-actions">'+
      (showDetails&&b.charges.length?iconButton('Ver parcelas da fatura','bill-details',b.id,'list'):'')+
      paymentButtons('bill',b.id,b.open,b.paid,'Pagar')+'</div></td></tr>';
  });
  const totals = [['Total',list(bills,b=>b.amount)],['Falta pagar',list(bills,b=>b.open)]];
  return monthlyTable(['Cartão','Vencimento','Valor da fatura','Situação','Ações'],rows,totals,'Nenhuma fatura nesta visualização.');
}
function recurringTable(rows, pendingLabel) {
  const body = rows.map(e=>({...e,open:pending(e.amount,e.paid)})).sort(byPayment).map(e=>{
    const open=pending(e.amount,e.paid);
    const income=e.type==='income';
    return '<tr class="'+paymentRowClass(e)+'"><td><strong>'+esc(e.name)+'</strong></td><td>'+dateLabel(e.date)+'</td><td>'+
      monthlyValue(e.amount,'edit-month-entry',e.id,'Editar valor de '+e.name)+'</td><td>'+
      (e.amount?badge(open,e.date,income?'Recebido':'Pago'):'<span class="badge wait">Sem valor</span>')+
      (e.paid&&open?'<small>Restam '+money(open)+'</small>':'')+'</td><td>'+
      paymentButtons('entry',e.id,open,e.paid,income?'Receber':'Pagar')+'</td></tr>';
  });
  const totals = [['Total',list(rows,e=>e.amount)],[pendingLabel,list(rows,e=>pending(e.amount,e.paid))]];
  return monthlyTable(['Descrição','Data','Valor do mês','Situação','Ações'],body,totals,'Nenhum lançamento para este mês.');
}
function refundTable(rows) {
  const body = rows.map(e=>({...e,open:pending(e.share,e.repaid),paid:e.repaid})).sort(byPayment).map(e=>{
    const open=pending(e.share,e.repaid);
    return '<tr class="'+paymentRowClass(e)+'"><td><strong>'+esc(e.person)+'</strong><small>'+esc(e.name)+' · '+(e.index+1)+'/'+e.count+'</small></td><td>'+dateLabel(e.date)+
      '</td><td class="num">'+money(e.share)+'</td><td>'+badge(open,e.date,'Recebido')+
      (open&&e.repaid?'<small>Restam '+money(open)+'</small>':'')+'</td><td><div class="row-actions">'+
      iconButton('Editar reembolso','edit-month-refund',e.id,'edit')+paymentButtons('person',e.id,open,e.repaid,'Receber')+'</div></td></tr>';
  });
  const totals = [['Total',list(rows,e=>e.share)],['Falta receber',list(rows,e=>pending(e.share,e.repaid))]];
  return monthlyTable(['Pessoa','Vencimento','Valor do mês','Situação','Ações'],body,totals,'Nenhum reembolso previsto neste mês.');
}
function dashboard(data) {
  const balance = balanceForMonth(db,month);
  const receivable = data.incomeOpen+data.toReceive;
  const available = balance+receivable;
  const difference = receivable-data.outstanding;
  const result = balance+difference;
  const tone = value => value>0?'surplus':value<0?'shortfall':'neutral';
  const status = result>0?'Sobra prevista':result<0?'Falta prevista':'Contas cobertas no limite';
  const summary = '<section class="cash-overview" aria-label="Resumo financeiro">'+
    '<div class="cash-sources"><h2>Recursos para o mês</h2><dl class="cash-breakdown">'+
    '<div><dt>Saldo em conta do mês</dt><dd><strong>'+money(balance)+'</strong>'+
    iconButton('Editar saldo em conta','edit-account','','edit')+'</dd></div>'+
    '<div><dt>Entradas pendentes</dt><dd>'+money(data.incomeOpen)+'</dd></div>'+
    '<div><dt>Reembolsos pendentes</dt><dd>'+money(data.toReceive)+'</dd></div>'+
    '<div class="cash-total"><dt>Saldo + valores a receber</dt><dd>'+money(available)+'</dd></div></dl></div>'+
    '<div class="cash-result '+tone(result)+'"><div><h2>Depois de pagar o mês</h2>'+
    '<p class="cash-number">'+money(result)+'</p><p class="cash-status">'+status+'</p></div>'+
    '<dl class="cash-breakdown"><div><dt>A pagar no mês</dt><dd>'+money(data.outstanding)+'</dd></div>'+
    '<div><dt>A receber − a pagar <small>Sem o saldo em conta</small></dt><dd class="'+tone(difference)+'">'+money(difference)+'</dd></div></dl></div></section>';
  return intro('PLANEJAMENTO MENSAL','Meu mês','Edite os valores de '+monthLabel(month)+' e registre o que já foi pago ou recebido.')+summary+
    panel('Faturas dos cartões','Clique no valor da fatura para atualizar o total e o vencimento.',billTable(data.bills),button('Novo cartão','edit-card','','plus'))+
    panel('Contas fixas','O valor pode mudar de um mês para o outro.',recurringTable(data.fixed,'Falta pagar'),button('Nova conta fixa','new-entry','fixed','plus'))+
    panel('Entradas','Salários, benefícios e outros recebimentos do mês.',recurringTable(data.income,'Falta receber'),button('Nova entrada','new-entry','income','plus'))+
    panel('Reembolsos','Valores a receber de quem usou seu cartão, inclusive em parcelas.',refundTable(data.receivables),button('Novo reembolso','new-entry','refund','plus'));
}
function cardPage(data) {
  const cards = data.bills.map(b=>{
    const future = list(db.entries.filter(e=>e.card===b.id),e=>{
      let total=0;
      const first=firstBillingMonth(e);
      for(let i=0;i<e.count;i++) {
        const m=shift(first,i);
        if(m>month&&!entryExcluded(e,m)) total+=Math.floor(e.amount/e.count)+Number(i<e.amount%e.count);
      }
      return total;
    });
    return '<div class="list-row"><div><strong>'+esc(b.name)+'</strong><small>Vence dia '+b.due+' · '+(b.close?'Fecha dia '+b.close:'Fechamento a definir')+' · '+(b.limit?'Limite '+money(b.limit):'Limite a definir')+'</small><small>Parcelas dos meses seguintes '+money(future)+'</small></div>'+iconButton('Editar cartão','edit-card',b.id,'edit')+'</div>';
  }).join('');
  const filter = '<div class="filters"><label><select id="bill-filter" aria-label="Filtrar faturas">'+options([['open','Em aberto'],['all','Todas do mês'],['paid','Pagas']],filters.billMode)+'</select></label></div>';
  const bills=data.bills.filter(b=>filters.billMode==='open'?b.open:filters.billMode==='paid'?b.paid&&!b.open:true);
  return intro('FATURAS E LIMITES','Cartões','Acompanhe o vencimento, registre o pagamento e consulte as próximas parcelas.',button('Novo cartão','edit-card','','plus','primary'))+
    panel('Faturas de '+monthLabel(month),'O pagamento reduz o saldo em aberto da fatura.',filter+billTable(bills,true))+
    panel('Meus cartões','Edite os dias de fechamento e vencimento.',cards||empty('Cadastre o primeiro cartão.'),'<a class="button" href="#limites">Ver limites</a>');
}
function limitsPage() {
  const cards = db.cards.map(card=>({card,available:availableCardLimit(db,card)}))
    .sort((a,b)=>(b.available??-1)-(a.available??-1)||a.card.name.localeCompare(b.card.name,'pt-BR'));
  const percentage = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
  const rows = cards.map(({card,available})=>{
    const used = available===null?'—':money(card.limit-available);
    let usage = '—';
    if (available!==null && card.limit>0) {
      const percent = Math.round((card.limit-available)/card.limit*1000)/10;
      const tone = percent>=80?'critical':percent>=60?'attention':'comfortable';
      usage = '<div class="limit-usage '+tone+'"><strong>'+percentage.format(percent)+'%</strong>'+
        '<span class="limit-track" aria-hidden="true"><span style="width:'+percent+'%"></span></span></div>';
    }
    return '<tr><td><strong>'+esc(card.name)+'</strong></td><td class="num">'+money(card.limit)+'</td>'+
      '<td class="num">'+used+'</td><td class="num">'+(available===null?'A informar':money(available))+'</td><td>'+usage+'</td>'+
      '<td>'+(card.limitSnapshot?dateLabel(card.limitSnapshot.date):'—')+'</td><td><div class="row-actions">'+
      iconButton('Editar limite de '+card.name,'edit-limit',card.id,'edit')+'</div></td></tr>';
  });
  const legend = '<div class="limit-legend" aria-label="Faixas de uso do limite">'+
    '<span class="comfortable">Abaixo de 60%</span><span class="attention">De 60% a 79,9%</span>'+
    '<span class="critical">80% ou mais</span></div>';
  const withBase = cards.filter(({available})=>available!==null);
  const totalLimit = list(cards,({card})=>card.limit);
  const limitWithBase = list(withBase,({card})=>card.limit);
  const totalAvailable = list(withBase,({available})=>available);
  const totalUsed = limitWithBase-totalAvailable;
  const footer = '<tfoot><tr><th scope="row">Totais</th><td class="num">'+money(totalLimit)+'</td>'+
    '<td class="num">'+(withBase.length?money(totalUsed):'—')+'</td>'+
    '<td class="num">'+(withBase.length?money(totalAvailable):'—')+'</td>'+
    '<td>'+(limitWithBase?percentage.format(totalUsed/limitWithBase*100)+'%':'—')+'</td><td colspan="2"></td></tr></tfoot>';
  const totalsNote = withBase.length<cards.length
    ? '<p class="limit-totals-note">O limite total soma todos os cartões. Em uso, disponível e % usado consideram os cartões com valor disponível informado.</p>' : '';
  return intro('CARTÕES DE CRÉDITO','Limites dos cartões','Informe o limite total e o valor livre que aparece no app do cartão.')+
    panel('Limite disponível','O valor livre estimado aumenta ao baixar uma fatura e diminui ao estornar a baixa. Atualize a base depois de novas compras ou quando conferir o valor no banco.',
      rows.length?legend+table(['Cartão','Limite total','Em uso','Disponível estimado','% usado','Data da base','Ações'],rows,footer)+totalsNote:empty('Cadastre um cartão para informar o limite.'));
}
function entryTable(rows) {
  return rows.length?table(['Lançamento','Categoria / tipo','Parcela ou valor','Ações'],rows.map(e=>'<tr><td><strong>'+esc(e.name)+'</strong><small>'+esc(e.cardName||types[e.type])+(e.count>1?' · '+(e.index+1)+'/'+e.count:'')+'</small></td><td>'+esc(e.category||types[e.type])+(e.share?'<small>'+esc(e.person)+' · '+money(e.share)+'</small>':'')+'</td><td class="num">'+money(e.amount)+'</td><td><div class="row-actions">'+iconButton('Editar lançamento','edit-entry',e.id,'edit')+'</div></td></tr>')):empty('Nenhum lançamento encontrado para este mês.');
}
function entriesPage(data) {
  const filter='<div class="filters"><input id="query" type="search" placeholder="Buscar lançamento" aria-label="Buscar lançamento" value="'+esc(filters.query)+'"><select id="entry-filter" aria-label="Tipo de lançamento">'+options([['','Todos os tipos'],...Object.entries(types)],filters.type)+'</select></div>';
  return intro('REGISTROS','Lançamentos','Gerencie os registros e use o parcelamento quando quiser projetar faturas futuras.',button('Novo lançamento','new-entry','card','plus','primary'))+
    panel('Registros do mês','Compras parceladas aparecem no mês de cada fatura.',filter+'<div id="entry-results">'+entryResults(data)+'</div>')+
    (data.loans.length?panel('Dinheiro recebido via cartão','Entradas de empréstimo registradas na data do recebimento.',data.loans.map(e=>'<div class="list-row"><div><strong>'+esc(e.name)+'</strong><small>'+dateLabel(e.date)+' · '+esc(db.cards.find(c=>c.id===e.card)?.name)+'</small></div><strong>'+money(e.cash)+'</strong>'+iconButton('Editar empréstimo','edit-entry',e.id,'edit')+'</div>').join('')):'')+
    billHistoryPanel();
}
function billHistoryPanel() {
  const history=(db.billHistory??[]).filter(e=>e.month===month);
  const cards=new Map(history.map(e=>[e.card,e.cardName]));
  for (const card of db.cards) cards.set(card.id,card.name);
  const filter='<div class="filters"><label>Cartão<select id="history-card" aria-label="Cartão do histórico">'+
    options([['','Todos os cartões'],...[...cards].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR'))],filters.historyCard)+'</select></label></div>';
  const time=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'medium',timeZone:'America/Fortaleza'});
  const rows=history.filter(e=>!filters.historyCard||e.card===filters.historyCard).reverse().map(e=>{
    const dateChange=e.beforeDate!==e.afterDate ? '<small>Vencimento '+dateLabel(e.beforeDate)+' → '+dateLabel(e.afterDate)+'</small>' : '';
    return '<tr><td>'+esc(time.format(new Date(e.recordedAt)))+'</td><td><strong>'+esc(e.cardName)+'</strong></td>'+
      '<td class="num">'+money(e.before)+'</td><td class="num">'+(e.difference>0?'+':'')+money(e.difference)+'</td>'+
      '<td class="num">'+money(e.after)+'</td><td>'+esc(e.reason)+dateChange+'</td></tr>';
  });
  return panel('Histórico das faturas','Alterações das faturas de '+monthLabel(month)+'. Horários de Fortaleza. Ajustes manuais registram a diferença sem exigir o cadastro de cada compra.',
    filter+(rows.length?table(['Data e hora','Cartão','Antes','Variação','Depois','Origem'],rows):
      empty('As próximas alterações de fatura aparecerão aqui automaticamente.')));
}
function entryResults(data) {
  const q=filters.query.trim().toLocaleLowerCase('pt-BR');
  const rows=data.rows.filter(e=>(!filters.type||e.type===filters.type)&&[e.name,e.person,e.cardName,e.category].some(v=>(v||'').toLocaleLowerCase('pt-BR').includes(q))).sort((a,b)=>a.date.localeCompare(b.date));
  return entryTable(rows);
}
function peoplePage(data) {
  const filter='<div class="filters"><select id="people-filter" aria-label="Filtrar reembolsos">'+options([['open','Em aberto'],['all','Todos do mês'],['paid','Recebidos']],filters.personMode)+'</select></div>';
  const groups=new Map();
  for(const e of data.receivables) {
    const open=pending(e.share,e.repaid);
    if(filters.personMode==='open'&&!open||filters.personMode==='paid'&&open) continue;
    if(!groups.has(e.person)) groups.set(e.person,[]);
    groups.get(e.person).push({...e,open,paid:e.repaid});
  }
  const body=[...groups].sort(([a],[b])=>a.localeCompare(b,'pt-BR')).map(([person,rows])=>{
    const detail=table(['Compra','Vence','Em aberto','Ações'],rows.sort(byPayment).map(e=>'<tr class="'+paymentRowClass(e)+'"><td><strong>'+esc(e.name)+'</strong><small>'+esc(e.cardName||'Reembolso')+' · '+(e.index+1)+'/'+e.count+' · '+money(e.share)+' · '+badge(e.open,e.date,'Recebido')+'</small></td><td>'+dateLabel(e.date)+'</td><td class="num">'+money(e.open)+'</td><td>'+paymentButtons('person',e.id,e.open,e.repaid,'Receber')+'</td></tr>'));
    return panel(esc(person),money(list(rows,e=>e.open))+' em aberto',detail);
  }).join('');
  return intro('COMPRAS DE TERCEIROS','Pessoas','Registre os reembolsos separadamente do pagamento da fatura.',button('Novo reembolso','new-entry','refund','plus'))+filter+(body||panel('Reembolsos','',empty('Nenhum reembolso nesta visualização. Informe o nome da pessoa e a parte a receber ao lançar uma compra.')));
}
function settingsPage() {
  return intro('ESPAÇO PESSOAL','Configurações','Gerencie os dados que você cadastrou.')+
    panel('Backup dos seus registros','Os registros ficam salvos no site. Você pode baixar uma cópia ou restaurar um backup.',
      '<div class="filters">'+button('Baixar backup','backup','','arrow')+button('Restaurar backup','restore','','history')+
      (browserBackup?button('Baixar cópia antiga deste navegador','browser-backup','','arrow'):'')+'</div>')+
    panel('Saldo da conta','Cada mês começa com saldo zero. Informe o saldo atual do mês. As baixas de entradas e reembolsos somam os valores recebidos a esse saldo.',button('Editar saldo em conta','edit-account','','edit'))+
    panel('Valores mensais','', '<div class="stack muted"><p>As pendências são do mês selecionado.</p><p>Ao editar o total de uma fatura, informe o valor cheio, incluindo as parcelas que já estiverem nele. Novas parcelas cadastradas depois desse ajuste entram na projeção dos meses indicados.</p></div>');
}
function render() {
  const active=page();
  $('nav').innerHTML=pageNames.map(([id,name,glyph])=>'<a href="#'+id+'" class="nav-item '+(id===active?'active':'')+'" '+(id===active?'aria-current="page"':'')+'>'+icon(glyph)+esc(name)+'</a>').join('');
  $('month').value=month;
  $('month-display').textContent=monthLabel(month).replace(' de ',' ');
  $('month-tabs').innerHTML=Array.from({length:7},(_,index)=>{
    const cycle=shift(month,index-3);
    if (!/^20/.test(cycle)) return '';
    const title=monthLabel(cycle);
    const label=new Intl.DateTimeFormat('pt-BR',{month:'short',year:'2-digit',timeZone:'UTC'}).format(new Date(cycle+'-01T12:00Z')).replace('.','');
    return '<button type="button" class="month-tab'+(cycle===month?' active':'')+'" data-action="month" data-id="'+cycle+'" aria-label="'+title+'"'+(cycle===month?' aria-current="date"':'')+'>'+label+'</button>';
  }).join('');
  const data=summarize(db,month);
  const views={painel:dashboard,cartoes:cardPage,limites:limitsPage,lancamentos:entriesPage,pessoas:peoplePage,configuracoes:settingsPage};
  $('add').disabled=revision===null;
  $('view').innerHTML=revision===null?'<p class="notice">'+esc(startupError)+'</p>':views[active](data);
}

const options = (items,selected) => items.map(([value,label])=>'<option value="'+esc(value)+'" '+(String(value)===String(selected)?'selected':'')+'>'+esc(label)+'</option>').join('');
const input = (name,type,value,attributes='') => '<input id="field-'+name+'" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attributes+'>';
const select = (name,items,value) => '<select id="field-'+name+'" name="'+name+'">'+options(items,value)+'</select>';
const field = (label,control,full=false) => '<label class="field '+(full?'full':'')+'">'+label+control+'</label>';
const amountInput = (name,n,extra='') => input(name,'number',n ? (n/100).toFixed(2) : '', 'step="0.01" min="0" max="1000000" '+extra);
const todayInMonth = m => m===localDate().slice(0,7)?localDate():m+'-01';
const cents = v => Math.round(Number(v)*100);
const formValue = (f,key) => String(f.get(key)??'').trim();
const uid = () => globalThis.crypto?.randomUUID?.() || 'r'+Date.now().toString(36)+Math.random().toString(36).slice(2);
function dialog(title,fields,callback,{save='Salvar',remove=null,removeLabel='Excluir',removeMessage='Confirme para excluir este registro.'}={}) {
  $('dialog-title').textContent=title;
  $('fields').innerHTML=fields;
  $('form-error').textContent='';
  $('dialog-actions').innerHTML=(remove?button(removeLabel,'delete','','','danger'):'')+button(callback?'Cancelar':'Fechar','close')+
    (callback?'<button class="button primary" type="submit">'+esc(save)+'</button>':'');
  saveForm=callback;
  deleting=remove?{run:remove,message:removeMessage}:null;
  if (!$('dialog').open) $('dialog').showModal();
}
function updateItem(items,item) {
  return items.some(e=>e.id===item.id) ? items.map(e=>e.id===item.id?item:e) : [...items,item];
}
function monthlyFields(label,amount,date,cycle) {
  return field(label,input('amount','number',(amount/100).toFixed(2),'required step="0.01" min="0" max="1000000"'))+
    field('Data',input('date','date',date,'required min="'+cycle+'-01" max="'+dueDate(cycle,31)+'"'));
}
function changeRangeFields(cycle, lastRefundMonth) {
  const periods=lastRefundMonth ? [['month','Somente este mês'],...(lastRefundMonth>cycle?[['remaining','Até a última parcela ('+monthLabel(lastRefundMonth)+')']]:[])] :
    [['month','Somente este mês'],['range','Deste mês até um mês escolhido']];
  return field('O que alterar',select('change',[['both','Valor e data'],['date','Somente a data'],['amount','Somente o valor']],'both'),true)+
    field('Aplicar alteração',select('apply',periods,'month'),true)+
    '<div class="full" id="range-end" hidden>'+field('Até o mês de',input('end','month',cycle,'required disabled min="'+cycle+'" max="2099-12"'),true)+'</div>';
}
function bindChangeRange() {
  $('field-apply').addEventListener('change',event=>{
    const ranged=event.target.value==='range';
    $('range-end').hidden=!ranged;
    $('field-end').disabled=!ranged;
  });
  $('field-change').addEventListener('change',event=>{
    $('field-amount').disabled=event.target.value==='date';
    $('field-date').disabled=event.target.value==='amount';
  });
}
function editBill(id) {
  const cycle=month;
  const bills=summarize(db,cycle).bills;
  if (!bills.length) {editCard('');return;}
  const bill=bills.find(b=>b.id===id) ?? bills[0];
  const chooser=field('Cartão',select('card',bills.map(b=>[b.id,b.name]),bill.id),true);
  dialog('Atualizar fatura',chooser+monthlyFields('Valor total da fatura (R$)',bill.amount,bill.date,cycle)+changeRangeFields(cycle)+
    '<p class="full muted">'+monthLabel(cycle)+'. Informe o total da fatura, incluindo o que já estiver lançado nela.'+
    (bill.paid ? ' Já foram registrados '+money(bill.paid)+' em pagamentos. Se o novo total for menor, a diferença aparece como “Pago a mais”.' : '')+'</p>'+
    '<div class="full filters">'+button('Adicionar compra parcelada','bill-installments',bill.id,'plus')+
    (bill.charges.length?button('Ver lançamentos da fatura','bill-details',bill.id,'list'):'')+'</div>',f=>{
    const adjustment={scope:'bill',target:bill.id,month:cycle,amount:cents(f.get('amount')),date:formValue(f,'date')};
    return commit(updateMonthlyRange(db,adjustment,f.get('apply')==='range'?formValue(f,'end'):cycle,formValue(f,'change')),'Faturas do período atualizadas.');
  });
  bindChangeRange();
  $('field-card').addEventListener('change',e=>editBill(e.target.value));
}
function addBillInstallments(cardId) {
  const cycle = month;
  const card = db.cards.find(c=>c.id===cardId);
  if (!card) return;
  const people=[...new Set(db.entries.map(e=>e.person).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  dialog('Adicionar compra parcelada',
    '<p class="full muted">'+esc(card.name)+' · Primeira parcela em '+monthLabel(cycle)+'. Use esta opção para compras que ainda não estão no total da fatura.</p>'+
    field('Descrição',input('name','text','','maxlength="120" placeholder="Opcional"'),true)+
    field('Valor total da compra (R$)',amountInput('amount',0,'required'))+
    field('Número de parcelas',input('count','number',3,'required min="2" max="120"'))+
    field('Haverá reembolso?',select('reimburse',[['no','Não'],['yes','Sim, outra pessoa pagará a compra']],'no'),true)+
    '<div class="full" id="purchase-person" hidden>'+field('Quem vai reembolsar?',
      input('person','text','','required disabled maxlength="80" list="purchase-people" placeholder="Digite o nome da pessoa"')+
      '<datalist id="purchase-people">'+people.map(name=>'<option value="'+esc(name)+'"></option>').join('')+'</datalist>',true)+
      '<p class="muted">O valor total será dividido nos mesmos meses e parcelas da compra.</p></div>'+
    '<div class="full">'+button('Voltar para a fatura','edit-bill',cardId,'prev')+'</div>',f=>{
      const amount = cents(f.get('amount'));
      const count = Number(f.get('count'));
      if (amount < count) throw new Error('Informe um valor que permita ao menos R$ 0,01 por parcela.');
      const reimburse=f.get('reimburse')==='yes';
      const person=reimburse?formValue(f,'person'):'';
      if (reimburse&&!person) throw new Error('Informe quem vai reembolsar a compra.');
      const purchase = {
        id:uid(), type:'card', card:cardId, name:formValue(f,'name')||'Compra parcelada',
        amount, count, first:cycle, date:todayInMonth(cycle), category:'A classificar', person, share:reimburse?amount:0,
      };
      return commit({...db,entries:[...db.entries,purchase]},reimburse?'Compra e reembolsos registrados em '+count+' parcelas.':'Compra adicionada em '+count+' faturas.');
    },{save:'Adicionar parcelas'});
  $('field-reimburse').addEventListener('change',event=>{
    const reimburse=event.target.value==='yes';
    $('purchase-person').hidden=!reimburse;
    $('field-person').disabled=!reimburse;
  });
}
function editMonthEntry(id, scope='entry') {
  const cycle=month;
  const data=summarize(db,cycle);
  const row=scope==='person' ? data.receivables.find(e=>e.id===id) : data.rows.find(e=>e.id===id&&['fixed','income'].includes(e.type));
  if(!row)return;
  const lastRefundMonth=scope==='person'?refundLastMonth(db,db.entries.find(e=>e.id===id)):null;
  dialog(scope==='person'?'Editar reembolso':'Editar valor do mês',monthlyFields('Valor do mês (R$)',scope==='person'?row.share:row.amount,row.date,cycle)+
    changeRangeFields(cycle,lastRefundMonth)+
    '<p class="full muted">'+esc(row.name)+' · '+monthLabel(cycle)+'</p>'+
    '<div class="full">'+button('Excluir por período','exclude-entry',id,'','danger')+'</div>',f=>{
    const adjustment={scope,target:id,month:cycle,amount:cents(f.get('amount')),date:formValue(f,'date')};
    const end=f.get('apply')==='remaining'?lastRefundMonth:f.get('apply')==='range'?formValue(f,'end'):cycle;
    return commit(updateMonthlyRange(db,adjustment,end,formValue(f,'change')),'Alterações do período salvas.');
  });
  bindChangeRange();
}
function editEntryExclusions(id) {
  const cycle = month;
  const entry = db.entries.find(e=>e.id===id);
  if (!entry) return;
  dialog('Excluir lançamento por período',
    '<p class="full muted">'+esc(entry.name)+' · '+monthLabel(cycle)+'</p>'+
    field('Período',select('period',[['month','Somente este mês'],['future','Este mês e os seguintes']],'month'),true),f=>{
      return commit(excludeEntryMonths(db,entry,cycle,f.get('period')==='future'),'Lançamento retirado do período selecionado.');
    },{save:'Confirmar exclusão'});
}
function editAccount() {
  const cycle = month;
  dialog('Saldo em conta',field('Saldo informado (R$)',input('amount','number',(balanceForMonth(db,cycle)/100).toFixed(2),'required step="0.01" min="-1000000" max="1000000"'),true)+
    '<p class="full muted">Informe o saldo atual de '+monthLabel(cycle)+'. Os próximos recebimentos serão somados automaticamente.</p>',f=>{
    const monthlyBalances = {...db.monthlyBalances,[cycle]:cents(f.get('amount'))};
    return commit({...db,monthlyBalances},'Saldo do mês salvo.');
  });
}
function editCard(id) {
  const c=db.cards.find(e=>e.id===id);
  if(id&&!c)return;
  const name=field('Nome do cartão',input('name','text',c?.name,'required maxlength="60"'),true);
  const due=field('Dia de vencimento',input('due','number',c?.due,'required min="1" max="31"'));
  const close=field('Dia de fechamento',input('close','number',c?.close||'','min="1" max="31" placeholder="Opcional"'));
  const limit=field('Limite do cartão (R$)',amountInput('limit',c?.limit),true);
  dialog(c?'Editar cartão':'Novo cartão',name+due+close+limit,f=>{
    const item={...c,id:c?.id||uid(),name:formValue(f,'name'),due:Number(f.get('due')),close:Number(f.get('close')),limit:cents(f.get('limit'))};
    return commit({...db,cards:updateItem(db.cards,item)},'Cartão salvo.');
  },{remove:c?()=>{
    if(db.entries.some(e=>e.card===c.id))throw new Error('Este cartão tem lançamentos vinculados. Exclua ou transfira esses lançamentos antes de remover o cartão.');
    return commit({...db,cards:db.cards.filter(e=>e.id!==c.id),adjustments:(db.adjustments??[]).filter(a=>a.scope!=='bill'||a.target!==c.id)},'Cartão excluído.');
  }:null});
}
function editLimit(id) {
  const card=db.cards.find(c=>c.id===id);
  if(!card)return;
  const available=availableCardLimit(db,card);
  dialog('Atualizar limite', '<p class="full muted">'+esc(card.name)+' · '+dateLabel(localDate())+'</p>'+
    field('Limite total (R$)',input('limit','number',(card.limit/100).toFixed(2),'required step="0.01" min="0" max="1000000"'))+
    field('Limite livre no banco (R$)',input('available','number',available===null?'':(available/100).toFixed(2),'required step="0.01" min="0" max="1000000"'))+
    '<p class="full muted">O valor livre informado vira a nova base. As baixas que já estão no histórico entram na conta uma única vez.</p>',f=>{
    const updated=recordCardLimit(db,card,cents(f.get('limit')),cents(f.get('available')),localDate());
    return commit({...db,cards:updateItem(db.cards,updated)},'Limite atualizado.');
  });
}
function entryFields(e, type) {
  const isCard=type==='card'||type==='loan';
  const date=e?.date||todayInMonth(month);
  const first=type==='loan'?firstBillingMonth({type,date,first:e?.first}):e?.first||month;
  const earliest=type==='loan'?shift(date.slice(0,7),1):'2000-01';
  const personNames=[...new Set(db.entries.map(e=>e.person).filter(Boolean))].sort();
  const personList='<datalist id="person-names">'+personNames.map(n=>'<option value="'+esc(n)+'"></option>').join('')+'</datalist>';
  return field('Tipo de lançamento',select('type',Object.entries(types),type),true)+
    field('Descrição',input('name','text',e?.name,'required maxlength="120" placeholder="Ex. compras do mercado"'),true)+
    (isCard?field('Cartão',select('card',[['','Selecione'],...db.cards.map(c=>[c.id,c.name])],e?.card||''),true):'')+
    field(type==='loan'?'Data em que recebeu':type==='card'?'Data da compra':type==='income'||type==='refund'?'Primeira data prevista':'Primeiro vencimento',
      input('date','date',date,'required min="2000-01-01" max="2099-12-31"'))+
    field(type==='loan'?'Total cobrado com taxas (R$)':type==='fixed'||type==='income'?'Valor mensal (R$)':'Valor total (R$)',amountInput('amount',e?.amount,'required'))+
    (isCard?field('Primeiro mês da fatura',input('first','month',first,'required min="'+earliest+'" max="2099-12"')):'')+
    (type==='fixed'?'<p class="full muted">Esta conta se repete mensalmente até dezembro de 2030. No painel, escolha se uma alteração vale só para o mês ou também para os seguintes.</p>':
      field(type==='income'?'Repetir por quantos meses?':'Quantidade de parcelas',input('count','number',e?.count||1,'required min="1" max="120"')))+
    (type==='loan'?field('Dinheiro recebido (R$)',amountInput('cash',e?.cash,'required'),true)+
      '<p class="full muted">A primeira parcela pode cair a partir do mês seguinte ao recebimento. Para atualizar o saldo em conta, edite o valor em Meu mês.</p>':'')+
    (type==='refund'?field('Quem vai reembolsar?',input('person','text',e?.person,'required maxlength="80" list="person-names"')+personList,true):'')+
    (type==='card'?field('Categoria',select('category',categories.map(c=>[c,c]),e?.category||'A classificar'),true)+
      field('Quem vai reembolsar?',input('person','text',e?.person,'maxlength="80" list="person-names" placeholder="Opcional"')+personList)+
      field('Total a receber (R$)',amountInput('share',e?.share,'placeholder="Opcional"'))+
      '<p class="full muted">Para uma compra inteiramente de outra pessoa, informe aqui o valor total da compra.</p>':'')+
    (isCard&&!db.cards.length?'<p class="full notice">Cadastre um cartão na tela Cartões para continuar.</p>':'');
}
function editEntry(id, type='card', initial=null) {
  const original=db.entries.find(e=>e.id===id);
  if(id&&!original)return;
  const e=initial||original;
  type=e?.type||type;
  dialog(original?'Editar lançamento':'Novo lançamento',entryFields(e,type)+
    (original?'<div class="full">'+button('Excluir por período','exclude-entry',id,'','danger')+'</div>':''),f=>{
    const type=formValue(f,'type'), date=formValue(f,'date'), person=formValue(f,'person');
    if(original&&type!==original.type&&db.payments.some(p=>p.scope!=='bill'&&p.target===id))throw new Error('Estorne as baixas deste lançamento antes de mudar o tipo.');
    const saved={id:original?.id||uid(),type,date,name:formValue(f,'name'),amount:cents(f.get('amount')),
      count:type==='fixed'?(original?.count||1):Number(f.get('count')||1),first:formValue(f,'first')||date.slice(0,7)};
    if (original?.excludedMonths) saved.excludedMonths=original.excludedMonths;
    if (original?.excludedFrom) saved.excludedFrom=original.excludedFrom;
    if (original?.through) saved.through=original.through;
    if(type==='card'||type==='loan')saved.card=formValue(f,'card');
    if(type==='card')Object.assign(saved,{category:formValue(f,'category'),person,share:cents(f.get('share'))});
    if(type==='loan'){
      saved.cash=cents(f.get('cash'));
      saved.first=firstBillingMonth(saved);
    }
    if(type==='refund')saved.person=person;
    const adjustments=(db.adjustments??[]).filter(a=>{
      if(a.scope!=='entry'||a.target!==saved.id)return true;
      const index=cycleIndex(saved.first,a.month);
      return ['fixed','income'].includes(saved.type)&&index>=0&&index<entryMonths(saved);
    });
    return commit({...db,entries:updateItem(db.entries,saved),adjustments},'Lançamento salvo.');
  },{
    remove:original?()=>commit(removeEntry(db,original),'Lançamento excluído.'):null,
    removeLabel:'Excluir lançamento inteiro',
    removeMessage:original?.type==='loan'
      ? 'A exclusão retira o empréstimo e recalcula as parcelas. As baixas já registradas nas faturas ficam no histórico.'
      : undefined,
  });
  $('field-type').addEventListener('change',event=>{
    const newType=event.target.value;
    const form=new FormData($('form'));
    const draft={type:newType,name:formValue(form,'name'),date:formValue(form,'date'),amount:cents(form.get('amount'))};
    editEntry(id,newType,draft);
  });
  function suggest() {
    const card=db.cards.find(e=>e.id===$('field-card').value);
    const date=$('field-date').value;
    if(!date)return;
    const firstField=$('field-first');
    if(type==='loan'){
      const earliest=shift(date.slice(0,7),1);
      if(!firstField.value||firstField.value===firstField.min||firstField.value<earliest)firstField.value=earliest;
      firstField.min=earliest;
    }else if(card?.close){
      firstField.value=cardMonth(date,card.close,card.due);
    }
  }
  $('field-card')?.addEventListener('change',suggest);
  if($('field-card'))$('field-date').addEventListener('change',suggest);
}
function editPayment(scope,target,cycle,id='') {
  const p=db.payments.find(e=>e.id===id);
  const details=paymentTarget(db,{scope,target,month:cycle});
  if(!details||id&&!p)return;
  const remaining=details.amount-details.paid;
  const available=(scope==='bill' ? Math.max(0,remaining) : remaining)+(p?.amount||0);
  const income=scope==='person'||scope==='entry'&&db.entries.some(e=>e.id===target&&e.type==='income');
  const heading=p?'Editar baixa':income?'Registrar recebimento':scope==='bill'?'Registrar pagamento da fatura':'Registrar pagamento';
  dialog(heading,'<p class="full muted">'+esc(details.title)+' · '+monthLabel(cycle)+' · Até '+money(available)+'</p>'+
    field('Valor (R$)',amountInput('amount',p?.amount||available,'required'))+
    field('Data da baixa',input('date','date',p?.date||localDate(),'required min="2000-01-01" max="'+localDate()+'"'))+
    (income?'<p class="full muted">O valor recebido será somado ao saldo em conta de '+monthLabel(cycle)+'. Ao editar a baixa, será aplicada a diferença.</p>':''),f=>{
      const payment={...p,id:p?.id||uid(),scope,target,month:cycle,date:formValue(f,'date'),amount:cents(f.get('amount'))};
      if(payment.amount>available)throw new Error('O valor excede o saldo disponível para esta baixa.');
      return commit({...db,payments:updateItem(db.payments,payment)},'Baixa salva.');
    },{
      remove:p?()=>commit({...db,payments:db.payments.filter(e=>e.id!==p.id)},'Baixa estornada.'):null,
      removeMessage:'Confirme para estornar a baixa. O valor correspondente volta a ficar em aberto.',
    });
}
function paymentHistory(scope,target,cycle) {
  const payments=db.payments.filter(e=>e.scope===scope&&e.target===target&&e.month===cycle);
  dialog('Histórico de baixas','<div class="full">'+payments.map(p=>'<div class="list-row"><div><strong>'+money(p.amount)+'</strong><small>'+dateLabel(p.date)+'</small></div>'+iconButton('Editar baixa','edit-payment',p.id,'edit')+'</div>').join('')+'</div>',null);
}
function billDetails(id) {
  const b=summarize(db,month).bills.find(e=>e.id===id);
  if(!b)return;
  dialog(b.name,'<p class="full muted">Vence em '+dateLabel(b.date)+' · '+money(b.amount)+' na fatura · '+money(b.open)+' em aberto</p><div class="full">'+entryTable(b.charges)+'</div>',null);
}
function exportData(data=db, prefix='contas-em-dia') {
  const file=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(file);
  const a=document.createElement('a');
  a.href=url;
  a.download=prefix+'-'+localDate()+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function setMonth(newMonth) {
  if(/^20\d\d-(0[1-9]|1[0-2])$/.test(newMonth)) {
    month=newMonth;
    render();
  }
}
function handleAction(btn) {
  const {action,id,scope,month:cycle}=btn.dataset;
  switch(action) {
    case 'close': $('dialog').close(); break;
    case 'month': setMonth(id); break;
    case 'edit-card': editCard(id); break;
    case 'edit-limit': editLimit(id); break;
    case 'edit-bill': editBill(id); break;
    case 'bill-installments': addBillInstallments(id); break;
    case 'edit-month-entry': editMonthEntry(id); break;
    case 'edit-month-refund': editMonthEntry(id,'person'); break;
    case 'edit-account': editAccount(); break;
    case 'new-entry': editEntry('',id); break;
    case 'edit-entry': editEntry(id); break;
    case 'exclude-entry': editEntryExclusions(id); break;
    case 'bill-details': billDetails(id); break;
    case 'pay': editPayment(scope,id,cycle); break;
    case 'history': paymentHistory(scope,id,cycle); break;
    case 'edit-payment': {
      const p=db.payments.find(e=>e.id===id);
      if(p)editPayment(p.scope,p.target,p.month,id);
      break;
    }
    case 'backup': exportData(); break;
    case 'browser-backup': exportData(browserBackup,'contas-em-dia-copia-do-navegador'); break;
    case 'restore': $('backup-input').click(); break;
    case 'delete': {
      const remove=deleting;
      if(remove)dialog('Confirmar exclusão','<p class="full muted">'+esc(remove.message)+'</p>',remove.run,{save:'Confirmar exclusão'});
      break;
    }
  }
}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
$('prev').innerHTML=icon('prev');
$('next').innerHTML=icon('next');
document.querySelector('.close').innerHTML=icon('close');
$('prev').addEventListener('click',()=>setMonth(shift(month,-1)));
$('next').addEventListener('click',()=>setMonth(shift(month,1)));
$('month').addEventListener('change',e=>setMonth(e.target.value));
$('add').addEventListener('click',()=>editBill(''));
window.addEventListener('hashchange',render);
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-action]');
  if(b)handleAction(b);
});
document.addEventListener('input',e=>{
  if(e.target.id==='query') {
    filters.query=e.target.value;
    $('entry-results').innerHTML=entryResults(summarize(db,month));
  }
});
document.addEventListener('change',e=>{
  const values={'people-filter':'personMode','bill-filter':'billMode','entry-filter':'type','history-card':'historyCard'};
  const name=values[e.target.id];
  if(name) {
    filters[name]=e.target.value;
    render();
  }
});
$('form').addEventListener('submit',async e=>{
  e.preventDefault();
  if(!saveForm||saving)return;
  saving=true;
  const controls=Array.from($('form').elements).filter(control=>!control.disabled);
  const data=new FormData(e.currentTarget);
  controls.forEach(control=>control.disabled=true);
  try {
    await saveForm(data);
    $('dialog').close();
  } catch(error) {
    $('form-error').textContent=error.message||'Não foi possível salvar.';
  } finally {
    saving=false;
    controls.forEach(control=>control.disabled=false);
  }
});
$('dialog').addEventListener('cancel',e=>{if(saving)e.preventDefault();});
$('backup-input').addEventListener('change',async e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(!file)return;
  try {
    const next=validate(JSON.parse(await file.text()));
    assertPayments(next);
    dialog('Restaurar backup','<p class="full muted">O backup tem '+next.entries.length+' lançamentos e '+next.payments.length+' baixas. Ao confirmar, ele substitui os registros salvos no site.</p>',()=>commit(next,'Backup restaurado.',true),{save:'Restaurar'});
  } catch {
    toast('Não foi possível ler este backup.');
  }
});
render();
loadData();
