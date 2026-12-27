// Stages and the rules that fill in a venture from one sentence. No AI service or key is needed.
export const PORTFOLIOS = {
  ideation: { title: 'Ideation Lab', stages: ['Spark', 'Validation'] },
  incubation: { title: 'Incubation', stages: ['Prototype', 'MVP Build', 'Pilot'] },
  ventures: { title: 'Ventures', stages: ['Launched', 'Go-to-Market', 'Scaling'] },
};
export const STAGES = Object.values(PORTFOLIOS).flatMap(p => p.stages);
export const SALES = ['Pre-revenue', 'In sales pipeline', 'Revenue generating'];

const DOMAINS = [
  ['HealthTech', 'Medi', 'health|doctor|patient|hospital|medicine|clinic|dose|fitness|diet'],
  ['EdTech', 'Learn', 'school|student|teacher|course|learn|exam|college|education|training'],
  ['FinTech', 'Fin', 'payment|bank|loan|invoice|expense|money|finance|budget|tax|billing'],
  ['AgriTech', 'Agri', 'farm|crop|agri|harvest|soil'],
  ['Commerce', 'Shop', 'shop|store|sell|order|cart|retail|market|product'],
  ['Mobility', 'Ride', 'travel|ride|vehicle|road|transport|delivery|route|parking'],
  ['WorkTech', 'Team', 'team|employee|leave|attendance|hr|payroll|meeting|task|project|office'],
  ['Technology', 'Nova', ''],
];
const ENDINGS = ['Flow', 'Nest', 'Pulse', 'Spark', 'Hive', 'Bridge', 'Mint', 'Craft', 'Loop', 'Sphere', 'Forge', 'Wise'];
const FILLER = new Set(('a an the and or for to of in on with that this which app application web mobile website platform system idea ' +
  'building built developing already launched deployed progress new build make create want need will can help helps helping users user people their them our your from into using use manage track').split(' '));

// Order matters: the most advanced signal wins.
const SIGNALS = [
  ['Scaling', /\bscaling\b|expanding/],
  ['Go-to-Market', /\bin sales\b|selling|paying customer|customers? (are )?using/],
  ['Launched', /already (built|deployed|launched)|\b(is|was) (deployed|launched|live)\b|in production/],
  ['Pilot', /\bpilot\b|\bbeta\b|testing with/],
  ['MVP Build', /in progress|\bbuilding\b|developing|under development/],
  ['Prototype', /prototype|mock ?up|wireframe|proof of concept/],
  ['Validation', /validat|research|survey|interview/],
];

const pick = (list, n) => list[((n % list.length) + list.length) % list.length];
export const hash = s => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
const cap = w => w[0].toUpperCase() + w.slice(1);

export function domainOf(text) {
  const t = text.toLowerCase();
  return DOMAINS.find(([, , re]) => re && new RegExp(`\\b(${re})`).test(t)) || DOMAINS.at(-1);
}
export function nameFor(text, variant = 0) {
  const words = (text.toLowerCase().match(/[a-z]{3,10}/g) || []).filter(w => !FILLER.has(w));
  const roots = [...new Set([...words.slice(0, 3), domainOf(text)[1].toLowerCase()])];
  const n = hash(text) + variant;
  const root = cap(pick(roots, variant));
  let end = pick(ENDINGS, n);
  if (end.toLowerCase() === root.toLowerCase()) end = pick(ENDINGS, n + 1);
  return root + end;
}
export const stageFor = text => (SIGNALS.find(([, re]) => re.test(text.toLowerCase())) || ['Spark'])[0];
export const portfolioOf = stage => Object.keys(PORTFOLIOS).find(k => PORTFOLIOS[k].stages.includes(stage));

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const count = v => Math.min(Math.max(Math.trunc(Number(v)) || 0, 0), 1e9);

// ICE: impact, confidence and ease, each 1-10. The score is their average out of 100.
const rating = (v, fallback) => Math.min(Math.max(Math.round(Number(v)) || fallback, 1), 10);

/** Builds a new venture, or applies `input` on top of `old`. Throws on a bad value. */
export function venture(input, old) {
  const pitch = str(input.pitch ?? old?.pitch, 280);
  if (pitch.length < 5) throw new Error('Describe the idea in a few words.');
  const stage = str(input.stage, 30) || old?.stage || stageFor(pitch);
  if (!STAGES.includes(stage)) throw new Error('Unknown stage.');
  const customers = count(input.customers ?? old?.customers);
  const sales = str(input.sales, 30) || old?.sales || (customers > 0 || stage === 'Scaling' ? 'Revenue generating'
    : stage === 'Go-to-Market' ? 'In sales pipeline' : 'Pre-revenue');
  if (!SALES.includes(sales)) throw new Error('Unknown sales status.');
  const link = str(input.link ?? old?.link, 200);
  if (link && !/^https?:\/\//i.test(link)) throw new Error('The link must start with http:// or https://');
  const ice = Object.fromEntries(['impact', 'confidence', 'ease'].map(k => [k, rating(input[k], old?.[k] || 5)]));
  const history = old?.history || (old ? [{ stage: old.stage, at: old.created }] : []);
  return {
    ...ice,
    score: Math.round((ice.impact + ice.confidence + ice.ease) * 10 / 3),
    next: str(input.next ?? old?.next, 120),
    history: history.at(-1)?.stage === stage ? history : [...history, { stage, at: new Date().toISOString() }].slice(-20),
    name: str(input.name, 40) || old?.name || nameFor(pitch),
    pitch, stage, sales, customers, link,
    domain: str(input.domain, 30) || old?.domain || domainOf(pitch)[0],
  };
}
