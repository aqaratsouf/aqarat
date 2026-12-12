const KINDS = {
  furnished: { tab: 'شقق مجهزة (باليوم)', unit: 'يوم', units: 'عدد الأيام', per: 'لليوم الواحد' },
  unfurnished: { tab: 'شقق غير مجهزة (بالشهر)', unit: 'شهر', units: 'عدد الأشهر', per: 'للشهر الواحد' },
};
const RELATIONS = ['زوجة', 'زوج', 'ابن', 'ابنة', 'أب', 'أم', 'أخ', 'أخت', 'جد', 'جدة', 'أخرى'];
let kind = null, me = null, ALL = [], F = { commune: '', district: '', max: '' };
const app = $('#app');
const remember = k => { try { localStorage.setItem('aq_kind', k); } catch {} sb.auth.updateUser({ data: { pref_kind: k } }).catch(() => {}); };

function renderTabs() {
  const t = $('#ktabs'); t.replaceChildren();
  for (const k of Object.keys(KINDS))
    t.append(h('button', { class: k === kind ? 'on' : '', onclick: () => { kind = k; remember(k); renderTabs(); load(); } }, KINDS[k].tab));
}

function chooseView() {
  app.replaceChildren(h('h2', {}, 'مرحباً ' + (userName(me) || '') + ' 👋'), h('div', { class: 'muted' }, 'ماذا تريد أن تكتري؟ (يُحفظ اختيارك في حسابك)'),
    h('div', { class: 'choose' },
      h('button', { class: 'pick', onclick: () => { kind = 'furnished'; remember(kind); listView(); } }, h('span', { class: 'ic' }, '🛏️'), h('span', { class: 'tx' }, h('b', {}, 'شقة مجهزة'), h('span', { class: 's' }, 'كراء باليوم — للعلاج والسياحة'))),
      h('button', { class: 'pick gold', onclick: () => { kind = 'unfurnished'; remember(kind); listView(); } }, h('span', { class: 'ic' }, '📅'), h('span', { class: 'tx' }, h('b', {}, 'شقة غير مجهزة'), h('span', { class: 's' }, 'كراء بالشهر أو السنة')))));
}

function listView() {
  app.replaceChildren(h('div', { class: 'tabs', id: 'ktabs' }), h('div', { id: 'flt' }), h('div', { class: 'grid', id: 'grid' }));
  F = { commune: '', district: '', max: '' };
  renderTabs(); load();
  }

const STEP = o => o.status === 'cancelled' ? ['no', '❌ تم إلغاء الطلب']
  : o.paid ? ['done', '💰 تم تسليم المبلغ للوسيط أو العامل']
  : o.status === 'confirmed' ? ['go', '✅ تمت الموافقة — بانتظار تسليم المبلغ'] : ['wait', '⏳ طلبك قيد الانتظار (بانتظار التأكيد)'];
async function showOrderListing(o) {
  try {
    const l = await rpc('my_order_listing', { p_order: o.id });
    const K = KINDS[l.kind] || KINDS.furnished;
    const ph = l.photos || [];
    const main = h('img', { class: 'main', alt: '' }), cap = h('div', { class: 'muted' }), thumbs = h('div', { class: 'thumbs' });
    const show = i => { main.src = photoUrl(ph[i].file); cap.textContent = ph[i].label; [...thumbs.children].forEach((t, j) => t.classList.toggle('on', j === i)); };
    ph.forEach((p, i) => thumbs.append(h('img', { src: photoUrl(p.file), alt: p.label, onclick: () => show(i) })));
    if (ph.length) show(0);
    const modal = $('#modal');
    const close = () => { modal.replaceChildren(); document.body.style.overflow = ''; };
    document.body.style.overflow = 'hidden';
    modal.replaceChildren(h('div', { class: 'modal', onclick: e => { if (e.target.classList.contains('modal')) close(); } },
      h('div', { class: 'box' },
        h('button', { class: 'btn sm x', onclick: close }, '✕ إغلاق'),
        h('h2', {}, l.title),
        ph.length ? h('div', { class: 'gal' }, main, cap, ph.length > 1 ? thumbs : null) : h('div', { class: 'muted' }, 'لا صور لهذه الشقة'),
        l.video ? h('video', { class: 'vid', controls: true, playsinline: true, preload: 'metadata', src: videoUrl(l.video) }) : null,
        h('div', { class: 'price' }, money(l.price) + ' ' + K.per),
        l.description ? h('p', { style: 'white-space:pre-wrap' }, l.description) : null,
        h('div', { class: 'muted' }, '📍 ' + l.address),
        !l.available ? h('div', { class: 'note' }, 'هذا العرض غير منشور حالياً.') : null,
        h('div', { class: 'note' }, '🔒 رقم صاحب الشقة ورابط الموقع في الخرائط يظهران لك في «طلباتي» بعد تسليم المبلغ للوسيط.'))));
  } catch (e) { toast(e.message, false); }
}
async function resendOrder(o) {
  if (!confirm('إعادة إرسال هذا الطلب بنفس البيانات؟')) return;
  try { await rpc('resend_my_order', { p_order: o.id }); toast('تمت إعادة إرسال طلبك ✅'); ordersView(); } catch (e) { toast(e.message, false); }
}
async function deleteOrder(o) {
  if (!confirm('حذف هذا الطلب من قائمتك؟')) return;
  try { await rpc('delete_my_order', { p_order: o.id }); toast('تم حذف الطلب'); ordersView(); } catch (e) { toast(e.message, false); }
}
async function editOrder(o) {
  try {
    const l = (await rpc('public_listings', { p_kind: o.kind })).find(x => x.id === o.listing_id);
    if (!l) return toast('هذا العرض لم يعد متاحاً', false);
    openListing(l, o);
  } catch (e) { toast(e.message, false); }
}

async function ordersView() {
  app.replaceChildren(h('div', { class: 'empty' }, 'جاري التحميل...'));
  try {
    const os = await rpc('my_orders');
    app.replaceChildren(h('h2', {}, 'طلباتي'), ...(os.length ? os.map(o => {
      const [cls, txt] = STEP(o);
      return h('div', { class: 'card pad' },
        h('div', {}, h('b', {}, o.listing_title + ' '), h('span', { class: 'step ' + cls }, txt)),
        h('div', { style: 'margin:6px 0' }, h('button', { class: 'btn sm', onclick: () => showOrderListing(o) }, '🏠 تفاصيل الشقة')),
        h('div', { class: 'muted' }, '📍 ' + o.address),
        h('div', {}, period(o) + ' — ' + o.units + ' ' + unitWord(o)),
        h('div', {}, 'المبلغ الإجمالي: ', h('b', {}, money(o.total))),
        o.status === 'cancelled' && o.cancel_reason ? h('div', { class: 'note' }, 'سبب الإلغاء: ' + o.cancel_reason) : null,
        o.status === 'cancelled' ? h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-top:10px' },
          h('button', { class: 'btn pri sm', onclick: () => resendOrder(o) }, '🔄 إعادة إرسال'),
          h('button', { class: 'btn sm', onclick: () => editOrder(o) }, '✏️ تعديل'),
          h('button', { class: 'btn red sm', onclick: () => deleteOrder(o) }, '🗑️ حذف')) : null,
        o.status === 'confirmed' && !o.paid ? h('div', { class: 'note' }, h('b', {}, 'تسليم المبلغ — يُسلَّم كل مبلغ لجهته على حدة:'),
          h('div', { class: 'sum' }, h('div', {}, h('span', {}, '1️⃣ مبلغ الوسيط (تسلّمه للوسيط الآن)'), h('b', {}, money(o.commission))),
            h('div', {}, h('span', {}, '2️⃣ مبلغ صاحب الشقة (تسلّمه لصاحب الشقة مباشرة)'), h('b', {}, money(o.owner_total))),
            h('div', {}, h('span', {}, 'المجموع'), h('b', {}, money(o.total)))),
          'بعد تسليم مبلغ الوسيط تظهر لك هنا بيانات صاحب الشقة ورابط موقع الشقة، ونرسلها لك أيضاً عبر واتساب.') : null,
        o.paid ? h('div', { class: 'sum' }, h('div', {}, h('span', {}, 'صاحب الشقة'), h('span', {}, o.owner_name)),
          h('div', {}, h('span', {}, 'هاتفه'), h('a', { class: 'link', href: 'tel:' + o.owner_phone }, o.owner_phone)),
          o.map_link ? h('div', {}, h('span', {}, 'الموقع'), h('a', { class: 'link', href: o.map_link, target: '_blank', rel: 'noopener' }, '📍 فتح الموقع في الخرائط')) : null) : null);
    }) : [h('div', { class: 'empty' }, 'لم تقدّم أي طلب بعد.')]));
  } catch (e) { app.replaceChildren(h('div', { class: 'empty' }, e.message)); }
}

requireAuth(app, { title: 'ابحث عن شقة للكراء', sub: 'سجّل دخولك أو أنشئ حساباً لتتصفح الشقق وتتابع طلباتك.' }, user => {
  me = user;
  const tabs = setNav([['الشقق', '#', () => (kind ? listView() : chooseView()), '🏠'], ['طلباتي', '#', () => { ordersView(); lb.refresh(true); }, '🧾'], ['الرئيسية', 'index.html', null, '🌐'], ['خروج', '#', logout]]);
  pushPrompt(app);
  const lb = liveBadge({ key: 'c_' + user.id, fetch: () => rpc('my_orders'), id: o => o.id, sig: o => o.status + ':' + o.paid, link: tabs[1] });
  let pref = (user.user_metadata || {}).pref_kind;
  try { pref = pref || localStorage.getItem('aq_kind'); } catch {}
  if (pref && KINDS[pref]) { kind = pref; listView(); } else chooseView();
  if (location.hash === '#orders') tabs[1].click();
  sideWorker();
});

async function load() {
  const g = $('#grid'); g.replaceChildren(h('div', { class: 'empty' }, 'جاري التحميل...'));
  try {
    ALL = await rpc('public_listings', { p_kind: kind });
    F = { commune: '', district: '', max: '' };
    renderFilters(); showList(); return;
  } catch (e) { g.replaceChildren(h('div', { class: 'empty' }, e.message)); }
}
function renderFilters() {
  const box = $('#flt'); if (!box) return;
  const communes = [...new Set(ALL.map(l => l.commune).filter(Boolean))];
  const districts = [...new Set(ALL.filter(l => !F.commune || l.commune === F.commune).map(l => l.district).filter(Boolean))];
  const cs = h('select', { onchange: () => { F.commune = cs.value; F.district = ''; renderFilters(); showList(); } }, h('option', { value: '' }, 'كل البلديات'), ...communes.map(x => h('option', { value: x }, x)));
  const ds = h('select', { onchange: () => { F.district = ds.value; showList(); } }, h('option', { value: '' }, 'كل الأحياء'), ...districts.map(x => h('option', { value: x }, x)));
  const mx = h('input', { type: 'number', min: 0, inputmode: 'numeric', placeholder: 'أقصى سعر (DA)', value: F.max, oninput: () => { F.max = mx.value; showList(); } });
  cs.value = F.commune; ds.value = F.district;
  const reset = h('button', { class: 'btn sm', onclick: () => { F = { commune: '', district: '', max: '' }; renderFilters(); showList(); } }, '✖ مسح الفرز');
  box.replaceChildren(h('div', { class: 'card pad', style: 'margin:10px 0' }, h('b', {}, '🔎 فرز العروض (اختياري)'),
    h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0' }, cs, ds), mx, h('div', { style: 'margin-top:8px' }, reset)));
}
function showList() {
  const g = $('#grid'); if (!g) return;
  try {
    const list = ALL.filter(l => (!F.commune || l.commune === F.commune) && (!F.district || l.district === F.district) && (!F.max || l.client_price <= +F.max));
    g.replaceChildren();
    if (!list.length) g.append(h('div', { class: 'empty' }, ALL.length ? 'لا توجد عروض تطابق الفرز. جرّب تغيير الشروط.' : 'لا توجد عروض حالياً في هذا القسم.'));
    for (const l of list) {
      const first = l.photos[0];
      g.append(h('div', { class: 'card', style: 'cursor:pointer', onclick: () => openListing(l) },
        first ? h('img', { class: 'ph', loading: 'lazy', alt: l.title, src: photoUrl(first.file) }) : h('div', { class: 'ph' }),
        h('div', { class: 'body' },
          h('div', { style: 'font-weight:700' }, l.title),
          h('div', { class: 'muted' }, '📍 ' + l.address),
          h('div', { class: 'price' }, money(l.client_price) + ' / ' + KINDS[l.kind].unit))));
    }
  } catch (e) { g.replaceChildren(h('div', { class: 'empty' }, e.message)); }
}

function openListing(l, pre) {
  const K = KINDS[l.kind];
  const main = h('img', { class: 'main', alt: '' });
  const cap = h('div', { class: 'muted' });
  const thumbs = h('div', { class: 'thumbs' });
  function show(i) {
    main.src = photoUrl(l.photos[i].file); cap.textContent = l.photos[i].label;
    [...thumbs.children].forEach((t, j) => t.classList.toggle('on', j === i));
  }
  l.photos.forEach((p, i) => thumbs.append(h('img', { src: photoUrl(p.file), alt: p.label, onclick: () => show(i) })));
  if (l.photos.length) show(0);

  // ----- نموذج الحجز (بدون أي وثائق) -----
  const today = iso(new Date());
  const furn = l.kind === 'furnished';
  const d1 = h('input', { type: 'date', min: today, required: true });
  const d2 = h('input', { type: 'date', min: today, required: furn });
  const units = h('input', { type: 'number', min: 1, max: 24, value: 1, required: !furn });
  const booked = h('div', { class: 'note', style: 'display:none' });
  const warn = h('div', { class: 'note', style: 'display:none;background:#fee2e2;color:#991b1b' });
  let ranges = [];
  rpc('public_booked_ranges', { p_listing: l.id }).then(r => {
    ranges = r || [];
    if (ranges.length) {
      booked.style.display = '';
      booked.replaceChildren('📅 تواريخ محجوزة مسبقاً: ', ...ranges.map(x => h('div', {}, 'من ' + fd(x.start_date) + ' إلى ' + fd(x.end_date))));
    }
    upd();
  }).catch(() => {});
  const range = () => {
    if (!d1.value) return null;
    if (furn) return d2.value && d2.value > d1.value ? [d1.value, d2.value, Math.round((new Date(d2.value) - new Date(d1.value)) / 864e5)] : null;
    const u = parseInt(units.value) || 0;
    return u >= 1 && u <= 24 ? [d1.value, addMonths(d1.value, u), u] : null;
  };
  const sum = h('div', { class: 'sum' });
  const comps = h('div');
  const name = h('input', { required: true, maxlength: 80, autocomplete: 'name', value: userName(me) });
  const tel = h('input', { type: 'tel', required: true, inputmode: 'tel', placeholder: '05XXXXXXXX', autocomplete: 'tel' });
  const agree = h('input', { type: 'checkbox', required: true });
  const btn = h('button', { class: 'btn pri', type: 'submit', style: 'width:100%;margin-top:8px' }, 'تأكيد طلب الحجز');

  function upd() {
    const r = range(), u = r ? r[2] : 0;
    const hit = r && ranges.find(x => x.start_date < r[1] && r[0] < x.end_date);
    warn.style.display = hit ? '' : 'none';
    if (hit) warn.textContent = '⛔ هذه التواريخ محجوزة للأسف (من ' + hit.start_date.split('-').reverse().join('/') + ' إلى ' + hit.end_date.split('-').reverse().join('/') + '). يرجى تغيير التاريخ.';
    sum.replaceChildren(...(r && !furn ? [h('div', {}, h('span', {}, 'تنتهي في'), h('span', {}, fd(r[1])))] : []),
      h('div', {}, h('span', {}, 'سعر ' + K.unit + ' واحد'), h('span', {}, money(l.client_price))),
      h('div', {}, h('span', {}, K.units), h('span', {}, u)),
      h('div', { class: 'tot' }, h('span', {}, 'السعر الإجمالي'), h('span', {}, money(l.client_price * u))));
  }
  [units, d1, d2].forEach(x => x.addEventListener('input', upd));
  d1.addEventListener('input', () => { if (d1.value) d2.min = addDays(d1.value, 1); });

  function addComp() {
    const c = h('div', { class: 'comp' },
      h('div', { class: 'row' },
        h('div', {}, h('label', {}, 'الاسم'), h('input', { 'data-f': 'name', required: true, maxlength: 40 })),
        h('div', {}, h('label', {}, 'اللقب'), h('input', { 'data-f': 'surname', required: true, maxlength: 40 }))),
      h('label', {}, 'صفة القرابة'),
      h('select', { 'data-f': 'relation' }, RELATIONS.map(r => h('option', { value: r }, r))),
      h('button', { type: 'button', class: 'btn red sm', style: 'margin-top:8px', onclick: () => c.remove() }, 'حذف المرافق'));
    comps.append(c);
  }

  const form = h('form', {},
    h('h3', {}, 'احجز هذه الشقة'),
    h('div', { class: 'row' },
      h('div', {}, h('label', {}, 'الاسم واللقب'), name),
      h('div', {}, h('label', {}, 'رقم الهاتف'), tel)),
    furn
      ? h('div', { class: 'row' }, h('div', {}, h('label', {}, 'من تاريخ (يوم/شهر/سنة)'), d1), h('div', {}, h('label', {}, 'إلى تاريخ (يوم/شهر/سنة)'), d2))
      : [h('label', {}, 'تاريخ بداية الكراء'), d1, h('label', {}, K.units), units],
    booked, warn, sum,
    h('h4', {}, 'المرافقون'),
    h('div', { class: 'muted' }, 'أضف كل شخص سيقيم معك، مع اسمه ولقبه وصفة قرابته.'),
    comps,
    h('button', { type: 'button', class: 'btn sm', onclick: addComp }, '+ إضافة مرافق'),
    h('div', { class: 'note' }, '⚠️ عليك الحفاظ على سلامة ونظافة الشقة وتجهيزاتها. نحن غير مسؤولين عمّا يترتب بينك وبين صاحب الشقة.'),
    h('label', { style: 'font-weight:400' }, agree, ' قرأت الملاحظة وأوافق عليها'),
    btn);
  if (pre) {
    name.value = pre.client_name || name.value; tel.value = pre.client_phone || '';
    if (pre.start_date >= today) d1.value = pre.start_date;
    if (furn && pre.end_date > d1.value && d1.value) d2.value = pre.end_date;
    if (!furn) units.value = pre.units;
    (pre.companions || []).forEach(k => { addComp(); const c = comps.lastChild; c.querySelector('[data-f=name]').value = k.name; c.querySelector('[data-f=surname]').value = k.surname; c.querySelector('[data-f=relation]').value = k.relation; });
    form.prepend(h('div', { class: 'note' }, '✏️ عدّل بيانات طلبك ثم أعد إرساله. سيُحذف الطلب الملغى القديم تلقائياً.'));
  }
  upd();

  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    btn.disabled = true; btn.textContent = 'جاري الإرسال...';
    try {
      const companions = [...comps.children].map(c => {
        const g = f => c.querySelector(`[data-f=${f}]`).value;
        return { name: g('name'), surname: g('surname'), relation: g('relation') };
      });
      const res = await rpc('create_order', { p: {
        listing_id: l.id, start_date: d1.value, end_date: furn ? d2.value : undefined, units: furn ? undefined : parseInt(units.value), client_name: name.value, client_phone: tel.value, companions } });
      if (pre) rpc('delete_my_order', { p_order: pre.id }).catch(() => {});
      form.replaceChildren(h('div', { class: 'sum' },
        h('h3', {}, '✅ تم استلام طلبك رقم ' + res.id),
        h('p', {}, 'من ' + fd(res.start_date) + ' إلى ' + fd(res.end_date)),
        h('p', {}, 'المبلغ الإجمالي: ' + money(res.total)),
        h('p', {}, 'سنتصل بك قريباً على الرقم ' + tel.value + ' لتأكيد الحجز.')));
      rpc('broker_whatsapp').then(p => { if (p) form.firstChild.append(waBtn('💬 أرسل طلبك للوسيط عبر واتساب', wa(p, `السلام عليكم، أنا ${name.value}، أريد حجز «${l.title}» من ${fd(res.start_date)} إلى ${fd(res.end_date)} (طلب رقم ${res.id}). هاتفي: ${tel.value}`), 'btn pri')); }).catch(() => {});
    } catch (e) { toast(e.message, false); btn.disabled = false; btn.textContent = 'تأكيد طلب الحجز'; }
  });

  const modal = $('#modal');
  const close = () => { modal.replaceChildren(); document.body.style.overflow = ''; };
  document.body.style.overflow = 'hidden';
  modal.replaceChildren(h('div', { class: 'modal', onclick: e => { if (e.target.classList.contains('modal')) close(); } },
    h('div', { class: 'box' },
      h('button', { class: 'btn sm x', onclick: close }, '✕ إغلاق'),
      h('h2', {}, l.title),
      h('div', { class: 'gal' }, main, cap, thumbs,
        l.video ? h('div', {}, h('div', { class: 'muted', style: 'margin-top:6px' }, '🎬 فيديو الشقة'), h('video', { class: 'vid', controls: true, playsinline: true, preload: 'metadata', src: videoUrl(l.video) })) : null),
      h('div', { class: 'price' }, money(l.client_price) + ' ' + K.per),
      h('p', {}, l.description),
      h('div', { class: 'muted' }, '📍 ' + l.address), h('div', { class: 'note' }, '🔒 رابط الموقع في الخرائط ورقم صاحب الشقة يصلانك عبر واتساب بعد تسليم المبلغ للوسيط.'),
      h('hr'), form)));
}


