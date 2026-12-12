const $ = (s, r = document) => r.querySelector(s);
const CFG = window.AQARAT;
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY);

// بناء عناصر DOM بأمان (بدون innerHTML) لتفادي حقن الشيفرة
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return e;
}

const fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
// المبلغ معزول بالكامل (LRI..PDI) كي لا يغيّر النص العربي ترتيب أرقامه أبداً
const money = n => '\u2066' + fmt(n) + '\u00A0DA' + '\u2069';
const fdate = t => '\u2066' + new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) + '\u2069';
const fd = d => { const [y, m, dd] = String(d).slice(0, 10).split('-'); return '\u2066' + dd + '/' + m + '/' + y + '\u2069'; };
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const addMonths = (s, n) => { const d = new Date(s + 'T00:00:00'), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); return iso(d); };
const withRate = (price, rate) => price + Math.floor(price * rate / 100 + 0.5);

// رسائل الخطأ العربية القادمة من قاعدة البيانات تُعرض كما هي، وغيرها برسالة عامة
function fail(error) {
  const m = (error && error.message) || '';
  return new Error(/[؀-ۿ]/.test(m) ? m : 'حدث خطأ، تأكد من الاتصال وحاول مرة أخرى');
}
async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw fail(error);
  return data;
}
async function ok(promise) {
  const { data, error } = await promise;
  if (error) throw fail(error);
  return data;
}

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map(v => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

// تصغير الصورة قبل الرفع (أقصى بعد 1400px) لتسريع الرفع وتوفير البيانات
function resizeToBlob(file, max = 1400, q = 0.8) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('اختر ملف صورة'));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => b ? resolve(b) : reject(new Error('تعذر معالجة الصورة')), 'image/jpeg', q);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('تعذر قراءة الصورة')); };
    img.src = url;
  });
}

async function uploadVideo(file) {
  if (file.size > VIDEO_MAX_MB * 1048576) throw new Error(`حجم الفيديو ${(file.size / 1048576).toFixed(0)} ميغابايت، والحد الأقصى ${VIDEO_MAX_MB}. صوّر فيديو أقصر (نحو 30 ثانية) أو بجودة أقل.`);
  const ext = file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : file.type === 'video/mp4' ? 'mp4' : ((file.name.match(/\.(mp4|webm|mov)$/i) || [])[1] || '').toLowerCase();
  if (!ext) throw new Error('صيغة الفيديو غير مدعومة. استخدم MP4 أو MOV أو WebM.');
  const ct = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' }[ext];
  const path = uuid() + '.' + ext;
  const { error } = await sb.storage.from('listing-videos').upload(path, file, { contentType: ct, cacheControl: '31536000' });
  if (error) throw new Error('تعذر رفع الفيديو، تأكد من حجمه واتصالك ثم حاول مرة أخرى');
  return path;
}

async function uploadTo(bucket, file) {
  const blob = await resizeToBlob(file);
  const path = uuid() + '.jpg';
  const { error } = await sb.storage.from(bucket).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw new Error('تعذر رفع الصورة، حاول مرة أخرى');
  return path;
}
// رفع صورة مع شريط تقدّم حقيقي (XHR)
async function uploadWithProgress(bucket, file, onProgress) {
  const blob = await resizeToBlob(file);
  const path = uuid() + '.jpg';
  const { data: { session } } = await sb.auth.getSession();
  await new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${CFG.SUPABASE_URL}/storage/v1/object/${bucket}/${path}`);
    x.setRequestHeader('apikey', CFG.SUPABASE_KEY);
    x.setRequestHeader('Authorization', 'Bearer ' + (session ? session.access_token : CFG.SUPABASE_KEY));
    x.setRequestHeader('Content-Type', 'image/jpeg');
    x.setRequestHeader('cache-control', 'max-age=31536000');
    x.upload.onprogress = e => { if (e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100)); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? (onProgress(100), resolve()) : reject(new Error('تعذر رفع الصورة، حاول مرة أخرى')));
    x.onerror = () => reject(new Error('تعذر رفع الصورة، تأكد من اتصالك'));
    x.send(blob);
  });
  return path;
}
const videoUrl = path => `${CFG.SUPABASE_URL}/storage/v1/object/public/listing-videos/${path}`;
const VIDEO_MAX_MB = 50;
const contractUrl = u => /^https:/.test(u) ? u : u;
const photoUrl = path => `${CFG.SUPABASE_URL}/storage/v1/object/public/listing-photos/${path}`;

function toast(msg, good = true) {
  const t = h('div', { class: 'toast ' + (good ? 'ok' : 'err') }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 4000);
}

function mapEmbed(l) {
  if (l.lat != null && l.lng != null)
    return h('iframe', { class: 'map', loading: 'lazy', referrerpolicy: 'no-referrer',
      src: `https://maps.google.com/maps?q=${encodeURIComponent(l.lat + ',' + l.lng)}&z=16&output=embed` });
  return null;
}
function mapLink(l) {
  const href = l.map_url || (l.lat != null ? `https://www.google.com/maps?q=${l.lat},${l.lng}`
    : `https://www.google.com/maps/search/${encodeURIComponent(l.address + ' واد سوف')}`);
  return h('a', { href, target: '_blank', rel: 'noopener noreferrer', class: 'link' }, '📍 فتح الموقع في الخرائط');
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// ---------- واتساب: رسائل جاهزة (تُرسَل بضغطة من المرسِل) ----------
const intl = p => p.startsWith('0') ? '213' + p.slice(1) : p.replace(/^\+/, '');
const wa = (phone, txt) => `https://wa.me/${intl(phone)}?text=${encodeURIComponent(txt)}`;
const waBtn = (label, href, cls = 'btn sm') => h('a', { class: cls, style: 'text-decoration:none', target: '_blank', rel: 'noopener', href }, label);
const period = o => `من ${fd(o.start_date)} إلى ${fd(o.end_date)}`;
const unitWord = o => o.kind === 'furnished' ? 'يوم' : 'شهر';
// رسالة لصاحب الشقة: تم كراء سكنك
const ownerMsg = (o, paid) => `السلام عليكم ${o.owner_name}، ${paid ? 'تم تسليم مبلغ الوساطة للوسيط أو العامل و' : ''}تم كراء شقتك «${o.listing_title}» من طرف الزبون ${o.client_name} (هاتفه: ${o.client_phone}) لمدة ${o.units} ${unitWord(o)} ${period(o)}. بدل الكراء الخاص بك: ${money(o.owner_total)} (تستلمه من الزبون مباشرة). نرجو تنبيه الزبون على الحفاظ على نظافة الشقة وتجهيزاتها. (عقارات سوف)`;
// رسالة للزبون عند الموافقة: المبلغ للوسيط والمبلغ لصاحب الشقة كلٌّ على حدة
const splitLines = o => `\n• تسلّم للوسيط: ${money(o.commission)}\n• تسلّم لصاحب الشقة: ${money(o.owner_total)}\n• المجموع: ${money(o.total)}\n`;
const clientApprovedMsg = o => `السلام عليكم ${o.client_name}، تمت الموافقة على حجزك «${o.listing_title}» ${period(o)}.\nالمبالغ المطلوبة منك:${splitLines(o)}سلّم مبلغ الوسيط وسنرسل لك رقم صاحب الشقة. (عقارات سوف)`;
// رسالة للزبون عند تسليم المبلغ
const clientPaidMsg = o => `السلام عليكم ${o.client_name}، تم حجز الشقة «${o.listing_title}» ${period(o)}.\nالمبالغ:${splitLines(o)}رقم صاحب الشقة للتواصل المباشر: ${o.owner_name} ${o.owner_phone}\nالعنوان: ${o.address}\n${o.map_link ? 'الموقع في الخرائط: ' + o.map_link + '\n' : ''}نتمنى لكم إقامة طيبة. (عقارات سوف)`;

// نافذة فيها أزرار واتساب جاهزة
function showMsgs(title, items) {
  const m = h('div', { class: 'modal', onclick: e => { if (e.target === m) m.remove(); } },
    h('div', { class: 'box', style: 'max-width:420px' },
      h('h3', {}, title), h('div', { class: 'muted' }, 'اضغط كل زر لفتح واتساب برسالة جاهزة ثم اضغط إرسال.'),
      h('div', { style: 'display:grid;gap:8px;margin:12px 0' }, items.map(([l, href]) => waBtn(l, href, 'btn pri'))),
      h('button', { class: 'btn', onclick: () => m.remove() }, 'إغلاق')));
  document.body.append(m);
}

const workerLink = () => new URL('worker.html', location.href).href;
const workerAppsOpen = () => rpc('worker_apps_open').catch(() => false);
// شريط التبويبات بالأيقونات (نفس تصميم لوحة الإدارة). العنصر: [نص, رابط, دالة, أيقونة]؛ «خروج» يذهب للهيدر
if (!/admin/.test(location.pathname)) document.body.classList.add('pub');
function tabsBar() {
  let bar = $('#tabs');
  if (!bar) { bar = h('nav', { id: 'tabs', class: 'tabbar', 'aria-label': 'الأقسام' }); document.querySelector('header.top').after(bar); }
  return bar;
}
function fixHH() { const hd = document.querySelector('header.top'); if (hd) document.documentElement.style.setProperty('--hh', hd.offsetHeight + 'px'); }
function makeTab([label, href, fn, icon, on]) {
  const a = h('a', { href: href || '#', class: 'tb' + (on ? ' on' : ''), onclick: fn ? (e => {
    e.preventDefault(); a.parentNode.querySelectorAll('.tb').forEach(x => x.classList.remove('on')); a.classList.add('on'); fn();
  }) : null }, h('span', { class: 'ic' }, icon || '•'), h('span', { class: 'lb' }, label));
  return a;
}
function setNav(items) {
  const bar = tabsBar(), nav = $('#nav');
  const out = items.find(x => x[0] === 'خروج');
  const tabs = items.filter(x => x !== out).map((x, i) => makeTab([...x, x[4] ?? (i === 0 && x[2] ? true : false)]));
  bar.replaceChildren(...tabs);
  if (nav) nav.querySelectorAll('a:not(.inst)').forEach(x => x.remove());
  if (out && nav) nav.prepend(h('a', { href: '#', class: 'out', onclick: e => { e.preventDefault(); out[2](); } }, 'خروج'));
  fixHH();
  return tabs;
}
// زر «طلب العمل»: يظهر فقط عندما يفعّله المدير
async function sideWorker() {
  const bar = tabsBar();
  if (!bar.querySelector('.wk') && await workerAppsOpen()) { const t = makeTab(['طلب العمل', 'worker.html', null, '👷']); t.classList.add('wk'); bar.append(t); }
}

// اسم الموقع وصورة الواجهة (يعدّلهما المدير من الإعدادات)
const bannerUrl = p => `${CFG.SUPABASE_URL}/storage/v1/object/public/site-assets/${p}`;
async function applySite() {
  let s = null;
  try { s = await rpc('site_info'); } catch {}
  if (!s) return;
  document.querySelectorAll('.sn').forEach(e => { e.textContent = s.name; });
  const b = $('#banner'); if (b && s.banner) b.src = bannerUrl(s.banner);
  document.title = document.title.replace('عقارات سوف', s.name);
}
applySite();

// نافذة سبب الإلغاء (اختيارية): تُرجع النص (قد يكون فارغاً) أو null عند التراجع
function askReason(title, hint = 'اكتب السبب الذي سيظهر للشخص (اختياري)') {
  return new Promise(resolve => {
    const t = h('textarea', { rows: 3, maxlength: 300, placeholder: hint, style: 'width:100%' });
    const m = h('div', { class: 'modal' }, h('div', { class: 'box', style: 'max-width:420px' },
      h('h3', {}, title), h('label', {}, 'السبب (اختياري)'), t,
      h('div', { style: 'display:flex;gap:8px;margin-top:12px' },
        h('button', { class: 'btn red', onclick: () => { m.remove(); resolve(t.value.trim()); } }, 'تأكيد'),
        h('button', { class: 'btn', onclick: () => { m.remove(); resolve(null); } }, 'تراجع'))));
    document.body.append(m); t.focus();
  });
}
const reasonLine = r => r ? `\nالسبب: ${r}\n` : ' ';
const clientCancelMsg = (o, r) => `السلام عليكم ${o.client_name}، نعتذر، تم إلغاء طلبك «${o.listing_title}» (${period(o)}).${reasonLine(r)}(عقارات سوف)`;
const ownerHideMsg = (l, r, rejected) => `السلام عليكم ${l.owner_name}، ${rejected ? 'نعتذر، لم يُقبل' : 'تم إخفاء'} عرضك «${l.title}».${reasonLine(r)}(عقارات سوف)`;

// ---- تثبيت التطبيق (PWA) ----
(() => {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const hdr = document.querySelector('header.top');
  if (standalone || !hdr || !('serviceWorker' in navigator)) return;
  let dp = null;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const b = h('button', { class: 'inst', type: 'button' }, '📲 ثبّت التطبيق');
  hdr.append(b);
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); dp = e; });
  addEventListener('appinstalled', () => { b.style.display = 'none'; toast('تم تثبيت التطبيق ✅'); });
  b.onclick = async () => {
    if (dp) { dp.prompt(); await dp.userChoice.catch(() => {}); dp = null; return; }
    const m = h('div', { class: 'modal', onclick: e => { if (e.target === m) m.remove(); } },
      h('div', { class: 'box', style: 'max-width:420px' }, h('h3', {}, 'تثبيت التطبيق'),
        h('p', {}, ios ? 'في سفاري: اضغط زر المشاركة ⬆️ ثم «إضافة إلى الشاشة الرئيسية».' : 'من قائمة المتصفح ⋮ (أعلى الشاشة) اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية». إن لم يظهر الخيار فقد يكون التطبيق مثبّتاً عندك.'),
        h('button', { class: 'btn', onclick: () => m.remove() }, 'إغلاق')));
    document.body.append(m);
  };
})();

// ===== إشعارات «الجديد» (رقم فوق الرابط وعلى أيقونة التطبيق المثبّت) =====
function appBadge(n) {
  try { if (n > 0) navigator.setAppBadge && navigator.setAppBadge(n); else navigator.clearAppBadge && navigator.clearAppBadge(); } catch {}
}
// يقارن حالة كل عنصر بآخر ما شاهده المستخدم؛ الفرق = «جديد»
function liveBadge({ key, fetch, id, sig, link }) {
  const K = 'aq_seen_' + key;
  const rd = () => { try { return JSON.parse(localStorage.getItem(K) || 'null'); } catch { return null; } };
  const wr = v => { try { localStorage.setItem(K, JSON.stringify(v)); } catch {} };
  const dot = h('span', { class: 'bdg' }); dot.hidden = true; link.append(dot);
  async function refresh(mark) {
    try {
      const items = await fetch(), cur = {};
      items.forEach(x => { cur[id(x)] = sig(x); });
      let seen = rd();
      if (!seen || mark) { wr(cur); seen = cur; }
      const n = Object.keys(cur).filter(k => seen[k] !== cur[k]).length;
      dot.textContent = n > 99 ? '99+' : String(n); dot.hidden = !n;
      appBadge(n);
    } catch {}
  }
  refresh(); setInterval(refresh, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  return { refresh };
}

// ===== إشعارات الهاتف (Web Push) =====
const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
async function pushSubscribe() {
  const reg = await navigator.serviceWorker.ready;
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') throw new Error('لم تسمح بالإشعارات من إعدادات المتصفح');
  const key = await rpc('push_public_key');
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
  const j = sub.toJSON();
  await rpc('save_push_sub', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  try { localStorage.setItem('aq_push', '1'); } catch {}
}
// بطاقة «فعّل التنبيهات» تظهر أعلى الصفحة للمستخدم المسجّل
async function pushPrompt(where) {
  if (!pushOK() || !where) return;
  let on = false; try { on = localStorage.getItem('aq_push') === '1'; } catch {}
  if (Notification.permission === 'denied') return;
  if (on && Notification.permission === 'granted') { pushSubscribe().catch(() => {}); return; }
  try { if (localStorage.getItem('aq_push_no') === '1') return; } catch {}
  const btn = h('button', { class: 'btn pri sm' }, '🔔 تفعيل');
  const no = h('button', { class: 'btn sm', style: 'margin-inline-start:6px' }, 'لاحقاً');
  const box = h('div', { class: 'note push' }, h('b', {}, location.pathname.includes('admin') ? '🔔 إشعارات الإدارة' : '🔔 إشعارات العروض الجديدة'), h('div', { class: 'muted' }, location.pathname.includes('admin') ? 'يصلك إشعار على هاتفك عند: طلب زبون جديد، مستخدم جديد، أو عرض بانتظار النشر.' : 'يصلك إشعار على هاتفك فور نشر شقة جديدة للكراء.'), h('div', { style: 'margin-top:8px' }, btn, no));
  btn.onclick = async () => { try { await pushSubscribe(); box.remove(); toast('تم تفعيل الإشعارات ✅'); } catch (e) { toast(e.message, false); } };
  no.onclick = () => { try { localStorage.setItem('aq_push_no', '1'); } catch {} box.remove(); };
  where.before(box);
}

// بلديات ولاية الوادي (للفرز واختيار موقع الشقة)
const COMMUNES = ['الوادي','الرباح','وادي العلندة','البياضة','النخلة','قمار','كوينين','الرقيبة','الحمراية','تغزوت','الدبيلة','حساني عبد الكريم','حاسي خليفة','الطالب العربي','دوار الماء','سيدي عون','الطريفاوي','المقرن','بن قشة','الورماس','اميه ونسة','سيدي خليل','العقلة','أخرى'];
