const app = $('#app');
const LSTATE = { pending: ['wait', '⏳ قيد المراجعة'], active: ['done', '✅ منشور للزبائن'], hidden: ['no', '❌ تم رفض العرض'], expired: ['no', '⌛ انتهت مدته (لا طلبات)'] };
const KLB = { furnished: 'مجهزة (باليوم)', unfurnished: 'غير مجهزة (بالشهر)' };

function listingDetails(l) {
  const ph = l.photos || [];
  const main = h('img', { class: 'ph', alt: l.title, src: ph[0] ? photoUrl(ph[0].file) : '' });
  const cap = h('div', { class: 'muted', style: 'text-align:center' }, ph[0] ? ph[0].label : '');
  const thumbs = h('div', { class: 'thumbs' }, ph.map(p => h('img', { src: photoUrl(p.file), alt: p.label, loading: 'lazy', onclick: () => { main.src = photoUrl(p.file); cap.textContent = p.label; } })));
  const row = (k, v) => v ? h('div', {}, h('span', {}, k), h('span', {}, v)) : null;
  return h('div', {},
    ph.length ? h('div', { class: 'gal' }, main, cap, ph.length > 1 ? thumbs : null) : h('div', { class: 'muted' }, 'لا صور لهذا العرض'),
    h('div', { class: 'sum' },
      row('العنوان', l.address), row('اسمك', l.owner_name), row('هاتفك', l.owner_phone),
      l.map_url ? h('div', {}, h('span', {}, 'الموقع'), h('a', { class: 'link', href: l.map_url, target: '_blank', rel: 'noopener' }, '📍 فتح في الخرائط')) : null,
      row('تاريخ النشر', l.published_at ? fd(l.published_at) : ''), row('أُرسل بتاريخ', fd(l.created_at))),
    l.description ? h('details', {}, h('summary', {}, 'وصف الشقة'), h('p', { style: 'white-space:pre-wrap;margin:6px 0' }, l.description)) : null);
}

async function myListingsView() {
  app.replaceChildren(h('div', { class: 'empty' }, 'جاري التحميل...'));
  try {
    const [ls, cst] = await Promise.all([rpc('my_listings'), rpc('my_contract_status').catch(() => null)]);
    app.replaceChildren(h('h2', {}, 'عروضي'), ...(ls.length ? [contractBox(cst, myListingsView)] : []), ...(ls.length ? ls.map(l => {
      const [cls, txt] = LSTATE[l.status] || LSTATE.pending;
      return h('div', { class: 'card pad' },
        h('div', {}, h('b', {}, l.title + ' '), h('span', { class: 'step ' + cls }, txt)),
        h('div', { class: 'muted' }, KLB[l.kind] + ' — سعرك: ' + money(l.price)),
        listingDetails(l),
        l.status_note ? h('div', { class: 'note' }, (l.status === 'hidden' ? 'سبب الرفض: ' : 'ملاحظة الإدارة: ') + l.status_note) : null,
        l.status === 'expired' ? h('button', { class: 'btn pri sm', style: 'margin-inline-end:6px', onclick: async () => { try { await rpc('renew_my_listing', { p_id: l.id }); toast('أُرسل طلب التجديد، وينتظر موافقة الإدارة'); myListingsView(); } catch (e) { toast(e.message, false); } } }, '🔄 تجديد العرض (بانتظار الموافقة)') : null,
        h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin:8px 0' },
          h('button', { class: 'btn sm', onclick: () => { if (l.status === 'active' && !confirm('سيُرسَل عرضك للمراجعة من جديد ويختفي عن الزبائن حتى توافق الإدارة على نشره. متابعة؟')) return; editListing(l.id); } }, l.status === 'active' ? '✏️ تعديل وإعادة الإرسال للمراجعة' : '✏️ تعديل وإعادة الإرسال'),
          h('button', { class: 'btn red sm', onclick: async () => { if (!confirm('حذف هذا العرض؟ سيختفي من قائمتك ومن الزبائن.')) return; try { await rpc('delete_my_listing', { p_id: l.id }); toast('تم حذف العرض'); myListingsView(); } catch (e) { toast(e.message, false); } } }, '🗑️ حذف العرض')),
        h('h4', {}, 'الحجوزات المؤكدة'),
        l.bookings.length ? l.bookings.map(b => h('div', { class: 'sum' },
          h('div', {}, h('span', {}, 'المدة'), h('span', {}, 'من ' + fd(b.start) + ' إلى ' + fd(b.end))),
          h('div', {}, h('span', {}, 'الزبون'), h('span', {}, b.client_name + ' (' + b.persons + ' أشخاص)')),
          h('div', {}, h('span', {}, 'هاتفه'), h('a', { class: 'link', href: 'tel:' + b.client_phone }, b.client_phone)),
          h('div', { class: 'tot' }, h('span', {}, 'بدل الكراء الخاص بك (تستلمه من الزبون مباشرة)'), h('span', {}, money(b.amount))),
          h('div', {}, h('span', {}, 'مبلغ الوساطة'), h('span', {}, b.paid ? '✅ سُلِّم للوسيط أو العامل' : '⏳ لم يُسلَّم بعد')))) : h('div', { class: 'muted' }, 'لا حجوزات مؤكدة بعد.'));
    }) : [h('div', { class: 'empty' }, 'لم تضف أي عرض بعد.')]));
  } catch (e) { app.replaceChildren(h('div', { class: 'empty' }, e.message)); }
}

let CUR_USER = null;
const contractDl = (c, chk) => h('a', { class: 'btn sm', style: 'display:inline-block;margin-top:6px;margin-inline-start:6px', href: contractUrl(c.file_url), download: 'عقد-وساطة-عقارات-سوف.pdf', onclick: () => { if (chk) chk.disabled = false; } }, '⬇️ تنزيل العقد (PDF) للقراءة أو الطباعة');
function contractBox(st, onDone) {
  if (!st) return null;
  if (st.required === false && !st.active) return null;
  if (st.active) return h('div', { class: 'note', style: 'background:#dcfce7;color:#166534' }, `✅ وافقتَ على عقد الوساطة (${st.active.version_title}) بتاريخ ${fd(st.active.signed_at)}، وهو يشمل كل عروضك الحالية والقادمة.`);
  const c = st.current;
  if (!c) return h('div', { class: 'note' }, 'عقد الوساطة غير متوفر حالياً، تواصل مع الإدارة.');
  const chk = h('input', { type: 'checkbox', disabled: true });
  const go = h('button', { class: 'btn pri', style: 'margin-top:8px', disabled: true }, '✅ موافق');
  const link = h('a', { class: 'btn sm', style: 'display:inline-block;margin-top:6px', href: contractUrl(c.file_url), target: '_blank', rel: 'noopener', onclick: () => { chk.disabled = false; } }, '📄 اطّلع على عقد الوساطة (PDF)');
  const dl = contractDl(c, chk);
  chk.addEventListener('change', () => { go.disabled = !chk.checked; });
  go.onclick = async () => { go.disabled = true; try { await rpc('accept_contract'); toast('تمت الموافقة على عقد الوساطة'); onDone && onDone(); } catch (e) { toast(e.message, false); go.disabled = false; } };
  return h('div', { class: 'note' }, h('b', {}, '📄 عقد الوساطة'),
    h('div', {}, 'يلزم الاطلاع على عقد الوساطة والموافقة عليه حتى يصلنا طلبك وندرس نشر عرضك. هو عقد واحد يشمل كل عروضك الحالية والقادمة.'),
    link, dl,
    h('label', { style: 'font-weight:400;display:block;margin-top:8px' }, chk, ' اطّلعتُ على عقد الوساطة وأوافق على شروطه'),
    go);
}
async function editListing(id) {
  try {
    const cur = await rpc('get_my_listing', { p_id: id });
    app.replaceChildren(h('h2', {}, 'تعديل العرض'), h('div', { class: 'muted' }, 'عدّل ما طُلب منك ثم أعد الإرسال ليراجعه المدير.'), addView(CUR_USER, myListingsView, cur));
  } catch (e) { toast(e.message, false); }
}

requireAuth(app, { title: 'صاحب الشقة', sub: 'سجّل دخولك أو أنشئ حساباً لتضيف شقتك وتتابع حجوزاتها.' }, user => {
  CUR_USER = user;
  const add = () => app.replaceChildren(h('h2', {}, 'أضف شقتك للكراء'), h('div', { class: 'muted' }, 'يظهر عرضك بعد مراجعته من طرفنا.'), addView(user, myListingsView));
  const tabs = setNav([['عروضي', '#', () => { myListingsView(); lb.refresh(true); }, '📋'], ['إضافة عرض', '#', add, '➕'], ['الرئيسية', 'index.html', null, '🌐'], ['خروج', '#', logout]]);
  pushPrompt(app);
  const lb = liveBadge({ key: 'o_' + user.id, fetch: () => rpc('my_listings'), id: l => l.id, sig: l => [l.status, l.status_note || '', l.bookings.length, l.bookings.filter(b => b.paid).length].join(':'), link: tabs[0] });
  if (location.hash === '#add') tabs[1].click(); else myListingsView();
  lb.refresh(true); sideWorker();
});

function addView(user, onDone, edit) {
let keep = edit ? (edit.photos || []).slice() : [];
const LABELS = ['غرفة نوم', 'صالون', 'مطبخ', 'حمام', 'مدخل / واجهة', 'أخرى'];
let RATE = 10, lat = null, lng = null;
const rowsBox = h('div');

const kindSel = h('select', {}, h('option', { value: 'furnished' }, 'شقة مجهزة — كراء باليوم'), h('option', { value: 'unfurnished' }, 'شقة غير مجهزة — كراء بالشهر'));
const title = h('input', { required: true, maxlength: 80, placeholder: 'مثال: شقة F3 مجهزة قرب وسط المدينة' });
const desc = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'عدد الغرف، الطابق، التجهيزات، التكييف...' });
const oname = h('input', { required: true, maxlength: 80, autocomplete: 'name', value: userName(user) });
const ophone = h('input', { type: 'tel', required: true, inputmode: 'tel', placeholder: '05XXXXXXXX' });
const communeSel = h('select', { required: true }, h('option', { value: '' }, '— اختر البلدية —'), ...COMMUNES.map(x => h('option', { value: x }, x)));
const district = h('input', { maxlength: 60, required: true, placeholder: 'مثال: الناظور، الرمال، 19 مارس' });
const addr = h('input', { required: true, maxlength: 200, placeholder: 'الحي / الشارع / أقرب معلم' });
const mapurl = h('input', { type: 'url', maxlength: 500, placeholder: 'رابط Google Maps (اختياري)' });
const locBtn = h('button', { type: 'button', class: 'btn sm' }, '📍 استخدم موقعي الحالي (وأنت داخل الشقة)');
const locInfo = h('span', { class: 'muted', style: 'margin-inline-start:8px' });
const price = h('input', { type: 'number', min: 1, required: true, placeholder: 'مثال: 5000' });
const priceLabel = h('label', {});
const preview = h('div', { class: 'sum' });
const agree = h('input', { type: 'checkbox', required: true });
const btn = h('button', { class: 'btn pri', type: 'submit', style: 'width:100%;margin-top:8px' }, 'إرسال العرض');

function unitWord() { return kindSel.value === 'furnished' ? 'اليوم' : 'الشهر'; }
function upd() {
  priceLabel.textContent = `سعر الكراء المطلوب (DA) في ${unitWord()}`;
  const p = parseInt(price.value) || 0, fee = withRate(p, RATE) - p;
  preview.replaceChildren(
    h('div', { class: 'row-sum' }, h('span', {}, 'سعرك (يصلك كاملاً)'), h('b', {}, money(p))),
    h('div', { class: 'row-sum plus' }, h('span', {}, `+ مبلغ الوسيط (${RATE}%)`), h('b', {}, money(fee))),
    h('div', { class: 'row-sum total' }, h('span', {}, '= المجموع للزبون'), h('b', {}, money(p + fee))));
}
price.addEventListener('input', upd); kindSel.addEventListener('change', upd);

locBtn.onclick = () => {
  if (!navigator.geolocation) return toast('المتصفح لا يدعم تحديد الموقع', false);
  locInfo.textContent = 'جاري التحديد...';
  navigator.geolocation.getCurrentPosition(p => { lat = p.coords.latitude; lng = p.coords.longitude; locInfo.textContent = '✅ تم حفظ الموقع'; },
    () => { locInfo.textContent = ''; toast('تعذر تحديد الموقع. يمكنك لصق رابط الخريطة بدلاً من ذلك.', false); }, { enableHighAccuracy: true, timeout: 15000 });
};

function addPhoto() {
  const sel = h('select', {}, LABELS.map(l => h('option', { value: l }, l)));
  const file = h('input', { type: 'file', accept: 'image/*', required: true });
  const bar = h('i'); const prog = h('div', { class: 'prog' }, bar); prog.hidden = true;
  const x = h('button', { type: 'button', class: 'btn red sm', onclick: () => { if (row._path && !confirm('حذف هذه الصورة؟')) return; row.remove(); } }, '✕');
  const row = h('div', { class: 'photos-row' }, sel, file, x, prog);
  row._get = () => ({ sel, file });
  file.addEventListener('change', async () => {
    row._path = null; row._busy = false; x.className = 'btn red sm'; x.textContent = '✕'; prog.hidden = true;
    if (!file.files[0]) return;
    row._busy = true; prog.hidden = false; bar.style.width = '0%'; bar.className = '';
    try {
      row._path = await uploadWithProgress('listing-photos', file.files[0], p => { bar.style.width = p + '%'; });
      x.className = 'btn ok sm'; x.textContent = '✓'; bar.className = 'done';
    } catch (e) { toast(e.message, false); bar.style.width = '0%'; prog.hidden = true; file.value = ''; }
    row._busy = false;
  });
  rowsBox.append(row);
}
if (!edit) addPhoto();
const keepBox = h('div');
function drawKeep() { keepBox.replaceChildren(...keep.map((p, i) => h('div', { class: 'photos-row' }, h('span', {}, '🖼️ ' + p.label), h('button', { type: 'button', class: 'btn red sm', onclick: () => { keep.splice(i, 1); drawKeep(); } }, '✕')))); }
drawKeep();

let needAccept = false;
const cBox = h('div');
rpc('my_contract_status').then(st => {
  if (!st || st.active || st.required === false) return;
  needAccept = true;
  const c = st.current;
  if (!c) { cBox.replaceChildren(h('div', { class: 'note' }, 'عقد الوساطة غير متوفر حالياً، تواصل مع الإدارة.')); return; }
  const chk = h('input', { type: 'checkbox', required: true, disabled: true });
  cBox.replaceChildren(h('div', { class: 'note' }, h('b', {}, '📄 عقد الوساطة'),
    h('div', {}, 'اطّلع على العقد أولاً (يشمل كل عروضك الحالية والقادمة، وتوافق عليه مرة واحدة)، ثم ضع العلامة. دون موافقتك لا يصلنا عرضك.'),
    h('a', { class: 'btn sm', style: 'display:inline-block;margin-top:6px', href: contractUrl(c.file_url), target: '_blank', rel: 'noopener', onclick: () => { chk.disabled = false; } }, '📄 اطّلع على عقد الوساطة (PDF)'),
    contractDl(c, chk),
    h('label', { style: 'font-weight:400;display:block;margin-top:8px' }, chk, ' اطّلعتُ على عقد الوساطة وأوافق على شروطه')));
}).catch(() => {});

const form = h('form', { class: 'card pad' });
form.append(
  h('label', {}, 'نوع الشقة'), kindSel,
  h('label', {}, 'عنوان العرض'), title,
  h('label', {}, 'وصف الشقة'), desc,
  h('div', { class: 'row' }, h('div', {}, h('label', {}, 'اسمك واللقب'), oname), h('div', {}, h('label', {}, 'رقم هاتفك'), ophone)),
  h('div', { class: 'muted' }, '🔒 رقم هاتفك لا يظهر للزبائن أبداً.'),
  h('div', { class: 'row' }, h('div', {}, h('label', {}, 'البلدية'), communeSel), h('div', {}, h('label', {}, 'الحي'), district)),
  h('label', {}, 'العنوان / أقرب معلم'), addr, h('div', { style: 'margin:6px 0' }, locBtn, locInfo), mapurl,
  priceLabel, price, preview,
  h('h4', {}, 'صور الشقة'),
  h('div', { class: 'muted' }, 'أضف صوراً للغرف والمطبخ والحمام (صورة واحدة على الأقل، حتى 20).'),
  keepBox, rowsBox,
  h('button', { type: 'button', class: 'btn sm', onclick: () => rowsBox.children.length < 20 && addPhoto() }, '+ إضافة صورة'),
  h('div', { class: 'note' }, '⚠️ نحن غير مسؤولين عمّا يقوم به الزبون داخل الشقة، ولا نتولى مراقبة سلامتها أو نظافتها. عليك تنبيه الزبون بنفسك إلى طلباتك الخاصة، مثل المحافظة على سلامة الشقة ونظافتها. كما أننا غير مسؤولين عن إبرام عقود الكراء بين الزبون وصاحب الشقة، ولا عن تسليم مبلغ الكراء، فأنت تستلمه من الزبون مباشرة.'),
  cBox,
  h('label', { style: 'font-weight:400' }, agree, ' قرأت الملاحظة وأوافق عليها'),
  btn);

form.addEventListener('submit', async ev => {
  ev.preventDefault();
  if ([...rowsBox.children].some(r => r._busy)) return toast('انتظر اكتمال رفع الصور (الشريط الأخضر)', false);
  btn.disabled = true; btn.textContent = 'جاري رفع الصور...';
  try {
    if (needAccept) await rpc('accept_contract');
    const photos = keep.slice();
    for (const r of rowsBox.children) {
      const { sel, file } = r._get();
      photos.push({ label: sel.value, file: r._path || await uploadTo('listing-photos', file.files[0]) });
    }
    const body = {
      kind: kindSel.value, title: title.value, description: desc.value, owner_name: oname.value, owner_phone: ophone.value,
      address: addr.value, lat, lng, map_url: mapurl.value, price: parseInt(price.value), photos };
    let lid = edit && edit.id;
    if (edit) await rpc('update_my_listing', { p_id: edit.id, p: body }); else { const r = await rpc('submit_listing', { p: body }); lid = r.id; }
    await rpc('set_listing_area', { p_id: lid, p_commune: communeSel.value, p_district: district.value });
    form.replaceChildren(h('div', { class: 'sum' }, h('h3', {}, '✅ تم استلام عرضك'),
      h('p', {}, '⏳ حالة العرض الآن: قيد المراجعة. سننشره بعد الموافقة عليه، وتتابع حالته وحجوزاته من «عروضي».'),
      h('button', { type: 'button', class: 'btn pri', onclick: onDone }, 'الذهاب إلى عروضي')));
  } catch (e) { toast(e.message, false); btn.disabled = false; btn.textContent = 'إرسال العرض'; }
});

if (edit) { kindSel.value = edit.kind; title.value = edit.title; desc.value = edit.description || ''; oname.value = edit.owner_name; ophone.value = edit.owner_phone; addr.value = edit.address; communeSel.value = edit.commune || ''; district.value = edit.district || ''; mapurl.value = edit.map_url || ''; price.value = edit.price; lat = edit.lat; lng = edit.lng; agree.checked = true; }
rpc('get_rate').then(r => { RATE = Number(r); upd(); }).catch(upd);
upd();
  return form;
}
