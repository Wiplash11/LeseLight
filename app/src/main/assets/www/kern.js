/* LeseLight Kern: reading intelligence without any key or server.
   Pure text logic, usable in the app and in Node tests: sentences, chapters, book analysis, speakers, speech text, page clean-up. */
(function(root, make){ if(typeof module === "object" && module.exports) module.exports = make(); else root.LeseKern = make(); })(typeof self !== "undefined" ? self : this, function(){
"use strict";
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ============================================================ language
const STOP = {
  de: "der die das und ist nicht ein eine ich er sie es mit auf den dem von zu war sich auch als wie aber noch nur wenn wird haben sind",
  en: "the and of to in is was that it he she you for with his her on as at be this had not but they have from",
  fr: "le la les et de des un une est dans que qui pas ne pour sur avec il elle je vous nous mais était son ses au",
  es: "el la los las y de que en un una es no se por con para su lo como más pero sus le ya había era fue",
  it: "il la che di e un una è non per con si sono come più ma del della anche nel alla gli era lo ha al"
};
function detectLang(text){
  const n = text.length, parts = n > 24000 ? [0.1, 0.35, 0.6, 0.85].map(f => text.substr(Math.floor(n * f), 5000)) : [text.slice(0, 20000)];
  const words = parts.join(" ").toLowerCase().match(/\p{L}+/gu) || [], count = {};
  words.forEach(w => { count[w] = (count[w] || 0) + 1; });
  let best = "de", bs = 0;
  for(const l in STOP){ const s = STOP[l].split(" ").reduce((a, w) => a + (count[w] || 0), 0); if(s > bs){ bs = s; best = l; } }
  return bs < Math.max(2, words.length * 0.04) ? "de" : best;
}

// ============================================================ sentences, quotes, chapters
const MONTHS = "Januar|Jänner|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember";
// abbreviations that never end a sentence when something follows
const ABBR_END = new RegExp("(?:^|[\\s(„»\"])(?:z\\.\\s?B|d\\.\\s?h|u\\.\\s?a|o\\.\\s?ä|i\\.\\s?d\\.\\s?R|u\\.\\s?U|z\\.\\s?T|v\\.\\s?a|s\\.\\s?o|s\\.\\s?u|bzw|ca|Dr|Nr|S|vgl|Vgl|Hr|Hrn|Fr|Prof|St|Mio|Mrd|evtl|ggf|inkl|zzgl|Abb|Tab|Kap|Bd|Abs|Art|Str|geb|gest|Jh|sog|bes|resp|Mr|Mrs|Ms|Jr|Dipl|Ing|med|phil|jur|Aufl|Hrsg|lat|engl|franz|griech|allg|Tel|Anm|[A-ZÄÖÜ])\\.\\s*$");
const ORD_END = /(?:^|[\s(])\d{1,2}\.\s*$/;
const splitters = {};
function sentences(p, lang){
  if(splitters[lang] === undefined){ try{ splitters[lang] = new Intl.Segmenter(lang, {granularity: "sentence"}); }catch(e){ splitters[lang] = null; } }
  const sg = splitters[lang];
  const parts = sg ? Array.from(sg.segment(p), s => s.segment) : p.split(/(?<=[.!?…]["“”»«]?)\s+(?=\S)/).map(s => s + " ");
  const out = [];
  parts.forEach(s => {
    const prev = out[out.length - 1];
    if(prev !== undefined){
      const lower = /^\s*[\p{Ll},;:)]/u.test(s);
      const ordinal = ORD_END.test(prev) && (lower || new RegExp("^\\s*(" + MONTHS + "|Jahrhundert|Kapitel|Mal|Klasse|Platz|Stock|Lebensjahr|Juli)").test(s) || /(?:am|der|dem|den|vom|zum|im|des|bis|ab|ins|beim)\s+\d{1,2}\.\s*$/.test(prev));
      if(ABBR_END.test(prev) || ordinal || (lower && /[.…]["“”»«]?\s*$/.test(prev)) || (lower && /[!?]["“”»«]\s*$/.test(prev))){ out[out.length - 1] = prev + s; return; }
      if(!/[\p{L}\p{N}]/u.test(s)){ out[out.length - 1] = prev + s; return; }
    }
    out.push(s);
  });
  return out;
}

// which way the guillemets point in this text: German »so« or French/Swiss «so»
function quoteDir(text){
  const t = text.length > 300000 ? text.slice(0, 300000) : text;
  const g = (t.match(/»\p{L}/gu) || []).length, f = (t.match(/«\s?\p{L}/gu) || []).length;
  return g >= f ? "de" : "fr";
}
// splits a paragraph into spoken lines and narration; returns [{t, q}]
function quoteSpans(p, dir){
  const open = dir === "fr" ? "„«" : "„»", out = [];
  let i = 0, start = 0, inQ = null, qs = 0;
  const closes = {"„": "“”\"", "»": "«", "«": "»", "“": "”\"", "\"": "\"“”"};
  const isOpen = (c, k) => open.includes(c) || ((c === "“" || c === "\"") && /\S/.test(p[k + 1] || "") && (k === 0 || /[\s(—–:-]/.test(p[k - 1])));
  for(i = 0; i < p.length; i++){
    const c = p[i];
    if(!inQ){ if(isOpen(c, i)){ inQ = c; qs = i; } }
    else if(closes[inQ].includes(c)){
      let e = i + 1; while(e < p.length && /[,.;!?]/.test(p[e])) e++;
      const inner = p.slice(qs + 1, i), before = p.slice(start, qs), after = p.slice(e, e + 30);
      const words = inner.trim().split(/\s+/).length;
      const spoken = /[.!?…–—-]\s*$/.test(inner) || p[i + 1] === "," || /:\s*$/.test(before) || (qs === start && !before.trim() && !after.trim() && words > 1) || (/,\s*$/.test(inner));
      if(spoken && (words > 1 || /[.!?…,]\s*$/.test(inner) || p[i + 1] === ",")){
        if(before.trim()) out.push({t: before, q: false});
        out.push({t: p.slice(qs, e), q: true}); start = e; i = e - 1;
      }
      inQ = null;
    }
  }
  if(inQ && qs >= start && p.length - qs > 12 && /^[„»«“"]/.test(p.slice(qs)) && !/[“”«»"]/.test(p.slice(qs + 1))){   // speech that runs on into the next paragraph
    if(p.slice(start, qs).trim()) out.push({t: p.slice(start, qs), q: false});
    out.push({t: p.slice(qs), q: true}); start = p.length;
  }
  if(p.slice(start).trim()) out.push({t: p.slice(start), q: false});
  return out.length ? out : [{t: p, q: false}];
}

const ORDW = "Erst|Zweit|Dritt|Viert|Fünft|Sechst|Siebent|Siebt|Acht|Neunt|Zehnt|Elft|Zwölft|Dreizehnt|Vierzehnt|Fünfzehnt|Sechzehnt|Siebzehnt|Achtzehnt|Neunzehnt|Zwanzigst|[A-ZÄÖÜ][a-zäöüß]{3,}undzwanzigst|Dreißigst|[A-ZÄÖÜ][a-zäöüß]{3,}unddreißigst|Letzt";
const PART = "Kapitel|Capitel|Buch|Teil|Theil|Abschnitt|Akt|Aufzug|Auftritt|Szene|Scene|Gesang|Abteilung|Vorlesung|Brief|Abend|Abenteuer";
const H_STRONG = new RegExp("^(?:(?:" + PART + "|Chapter|Part|Book|Kap\\.|Lektion|Modul)\\s+(?:\\d{1,3}|[IVXLC]{1,7}|[A-ZÄÖÜa-zäöü]{3,14})\\b.{0,70}|(?:" + ORDW + ")(?:e|es|er)\\s+(?:" + PART + ")\\b.{0,70}|(?:\\d{1,3})\\.\\s*(?:" + PART + ")\\b.{0,70}|(?:Prolog|Epilog|Vorwort|Einleitung|Einführung|Nachwort|Danksagung|Schluss|Schluß|Vorrede|Prologue|Epilogue|Introduction|Preface|Anhang|Zusammenfassung|Fazit)\\b.{0,50})$", "i");
const H_NUM = /^(?:\d{1,3}|[IVXLC]{1,7})[.)]?$/;
const H_NUMT = /^(?:\d{1,2}(?:\.\d{1,2}){0,2}\.?|[IVXLC]{1,6}\.)\s+\p{Lu}[^.!?;]{2,80}$/u;
function headingKind(p){
  if(p.length > 110 || /\n.*\n/.test(p)) return 0;
  const q = p.replace(/\s*\n\s*/g, " ").trim();
  if(/^#{1,4}\s+\S/.test(q)) return 3;
  if(H_STRONG.test(q) && !/[,;]$/.test(q) && !/^(?:teil|buch|abend|brief)\s+[a-zäöü]/i.test(q.replace(/^(\S+)\s+(eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf)\b.*/i, "$1 1"))) return 3;
  if(H_NUM.test(q)) return 2;
  if(H_NUMT.test(q)) return 2;
  return 0;
}
// paragraphs with their character offset in the text
function paragraphs(text){
  const out = [], re = /[^\n]+(?:\n(?![ \t]*\n)[^\n]*)*/g; let m;
  while((m = re.exec(text))){ if(m[0].trim()) out.push({o: m.index + (m[0].length - m[0].trimStart().length), raw: m[0].trim()}); }
  return out;
}
function findChapters(text){
  const ps = paragraphs(text), hs = [];
  ps.forEach((p, i) => { const k = headingKind(p.raw); if(k) hs.push({i, k, o: p.o, t: p.raw.replace(/^#+\s*/, "").replace(/\s*\n\s*/g, " ")}); });
  if(!hs.length) return [];
  let use = hs.filter(h => h.k === 3);
  const num = hs.filter(h => h.k === 2);
  // bare numbers count only when they run on: 1, 2, 3 …
  const val = t => { const d = t.match(/^\d+/); if(d) return +d[0]; const r = t.match(/^[IVXLC]+/); return r ? roman(r[0]) : 0; };
  let run = 0; for(let i = 1; i < num.length; i++) if(val(num[i].t) - val(num[i - 1].t) === 1 || val(num[i].t) === val(num[i - 1].t)) run++;
  if(num.length >= 2 && run >= (num.length - 1) * 0.6 && (use.length < 2 || num.length >= use.length)) use = use.concat(num).sort((a, b) => a.i - b.i);
  // a table of contents is a run of headings without text between them: keep only the last of such a run
  const keep = [];
  for(let i = 0; i < use.length; i++){
    let j = i; while(j + 1 < use.length && use[j + 1].i === use[j].i + 1) j++;
    if(j - i >= 3){ i = j; if(j + 1 < use.length || ps.length - use[j].i > 3) keep.push(use[j]); }
    else if(j > i){ keep.push(Object.assign({}, use[i], {t: use.slice(i, j + 1).map(h => h.t).join(" · ")})); i = j; }
    else keep.push(use[i]);
  }
  // a short line right after "Kapitel 3" is its title
  keep.forEach(h => { const n = ps[h.i + 1]; if(n && h.t.length < 24 && n.raw.length < 70 && !/[.!?:,;“”«»"]$/.test(n.raw) && /^\p{Lu}/u.test(n.raw) && !headingKind(n.raw) && !/\n/.test(n.raw)){ h.t += " · " + n.raw; } });
  if(keep.length > 2 && text.length / keep.length < 350) return [];
  return keep.map(h => ({o: h.o, t: h.t.slice(0, 90)}));
}
function roman(s){ const V = {I:1, V:5, X:10, L:50, C:100, D:500, M:1000}; let n = 0; for(let i = 0; i < s.length; i++){ const a = V[s[i]], b = V[s[i + 1]] || 0; n += a < b ? -a : a; } return n; }

const isVerse = lines => { if(lines.length < 2) return false; const L = lines.map(l => l.trim()), avg = L.reduce((a, l) => a + l.length, 0) / L.length, max = Math.max(...L.map(l => l.length)); if(L.some(l => /\p{Ll}-$/u.test(l))) return false; return (avg < 54 && max < 80 && L.filter(l => /^[^\p{L}]*\p{Lu}/u.test(l)).length >= L.length * 0.75) || (L.length > 2 && avg < 46 && max < 60 && (L.filter(l => /[,.;:!?]$/.test(l)).length >= L.length * 0.5 || L.slice(0, -1).filter(l => l.length > max * 0.78).length < (L.length - 1) * 0.7)); };
const MAXSEG = 260;
/* text → {ps, out, views, chapters}
   out: sentences {p, text, q: spoken line, h: heading, br: line break follows (verse)}
   views: what is shown at once, one chapter or a part of a long one */
function segment(text, lang, chapters){
  text = String(text || "").replace(/\r/g, "");
  const dir = quoteDir(text), list = paragraphs(text), out = [], ps = [];
  const heads = (chapters || []).slice().sort((a, b) => a.o - b.o); let hc = 0; const marks = [];
  list.forEach((para, pi) => {
    let isHead = false;
    while(hc < heads.length && heads[hc].o <= para.o + para.raw.length - 1){
      const h = heads[hc++]; marks.push({i: out.length, t: h.t}); if(para.raw.length < 120) isHead = true;
    }
    const lines = para.raw.split(/\n/).map(l => l.trim()).filter(Boolean);
    const verse = !isHead && isVerse(lines);
    const flat = verse ? null : para.raw.replace(/(\p{L})-\n\s*(?=\p{Ll})/gu, "$1").replace(/\s*\n\s*/g, " ").trim();
    ps.push(verse ? lines.join("\n") : flat);
    const push = (s, q, br) => {
      s = s.trim(); if(!s) return;
      while(s.length > MAXSEG){
        let cut = -1; const w = s.slice(0, MAXSEG - 20);
        for(const m of ["; ", ": ", " – ", ", "]){ const c = w.lastIndexOf(m); if(c > 90){ cut = c + m.length - 1; break; } }
        if(cut < 0) cut = w.lastIndexOf(" "); if(cut < 40) cut = MAXSEG - 20;
        out.push({p: pi, text: s.slice(0, cut + 1).trim(), q: q || undefined, c: true}); s = s.slice(cut + 1).trim();
      }
      if(s) out.push({p: pi, text: s, q: q || undefined, br: br || undefined});
    };
    if(isHead){ out.push({p: pi, text: flat.replace(/^#+\s*/, ""), h: true}); return; }
    if(verse){ lines.forEach((l, k) => push(l, false, k < lines.length - 1)); return; }
    quoteSpans(flat, dir).forEach(sp => { sentences(sp.t, lang).forEach(s => push(s, sp.q)); });
  });
  const chs = marks.filter((m, k) => m.i < out.length && (!marks[k + 1] || marks[k + 1].i !== m.i));
  if(chs.length && chs[0].i > 0) chs.unshift({i: 0, t: "Anfang"});
  const views = [], base = chs.length ? chs : (out.length ? [{i: 0, t: ""}] : []), VIEW = 260;
  base.forEach((c, k) => {
    const end = base[k + 1] ? base[k + 1].i : out.length, n = end - c.i, parts = Math.max(1, Math.round(n / VIEW)); let from = c.i;
    for(let j = 1; j <= parts; j++){
      let to = j === parts ? end : c.i + Math.round(n * j / parts);
      while(to < end && to > from && out[to].p === out[to - 1].p) to++;
      if(to > from){ views.push({from, to, t: c.t, ch: k, part: j, parts}); from = to; }
    }
  });
  return {ps, out, views, chapters: chs};
}

// ============================================================ book analysis
// word stems per topic; * = any ending. Weights come from how typical a word is, not how often it appears.
const LEX = {
  krimi: "kommissar* mord* mörder* ermittl* leiche* tatort* täter* verdächtig* polizei* polizist* detektiv* alibi* verhör* verhaft* zeuge* spurensicher* tatwaffe* opfer inspektor* staatsanwalt* kriminal* obduk* gerichtsmedizin* fingerabdr* motiv geständnis* untersuchungsrichter* erschossen ermordet* vergift* revier einbrecher* dieb* gauner* murder* detective* inspector* suspect* police* killer* alibi* victim* evidence sergeant*",
  horror: "grauen* grausig* grausen* gespenst* gespenstisch* geist geister* spuk* dämon* untot* zombie* vampir* gruft* friedhof* totenkopf* sarg särge kreatur* bestie* entsetz* unheimlich* schauder* schauer* gruselig* wahnsinn* albtraum* alptraum* finsternis leichenblaß leichnam* verwes* fluch verflucht* teufel* hölle* besessen* schrie gellend* ghost* demon* corpse* vampire* horror* undead haunted* grave* scream* dread*",
  fantasy: "drache* zauber* magie* magisch* magier* hexe* elfen elben* zwerg* ork orks ritter* schwert* prophezei* königreich* burg krone* thron* fee feen troll* riese riesen einhorn* amulett* runen* druide* schattenwesen verwunschen* dragon* wizard* sword* kingdom* magic* elves dwarf* throne* prophecy* spell*",
  scifi: "raumschiff* planet* galax* android* roboter* künstliche* hyperraum* sternenflotte* weltraum* weltenraum* mars marsbewohner* marsit* alien* außerirdisch* laser* kolonie* raumstation* umlaufbahn* cyber* klon* zeitreise* zeitmaschine* atmosphäre* luftschiff* rakete* teleport* schwerelos* hologramm* antrieb* spaceship* starship* galaxy robot* orbit* planet* android* warp*",
  liebe: "küss* kuss kuß geküßt* verliebt* liebte liebst liebe liebende* geliebt* sehnsucht* umarm* zärtlich* herzklopfen* hochzeit* braut* bräutigam* verlob* leidenschaft* eifersucht* eifersüchtig* schmacht* romant* flirt* begehr* lächeln* lippen liebsten* errötet* kiss* lover* darling* wedding* heart beloved embrace* passion*",
  kinder: "königssohn* königstochter* königskind* einmal prinz prinzen könig königin riese riesen zwerg* hexe* fee feen bienchen* käfer* honig* großmütterchen* häslein* kindlein* büblein* bübchen* mägdlein* kameraden spielen spielten häschen* bärchen* teddy* kuscheltier* igel* prinzessin* mama papa großmama* großpapa* großmutter* kindergarten* spielplatz* zwerglein* häuschen* mäuschen* mäuslein* vöglein* vögelchen* kinderlein* märchen* tierchen* blümchen* mütterchen* männlein* stiefmutter* hänschen* kätzchen* entlein* wichtel* spielzeug* kinder bäumchen* bettchen* bunny* fairy* teddy* mommy daddy kitten*",
  abenteuer: "gefahr* flucht* floh flohen verfolg* kampf* kämpf* angriff* überfall* schuss schuß schüsse schoß pistole* gewehr* messer* büchse* rannte* sprang galopp* pferde* indianer* pirat* räuber* schiff* kapitän* matrose* sturm* insel* wüste* expedition* beduine* explosion* explodier* sattel* jäger* säbel* feind* attack* gunshot* ship captain* pirate* chase* escape* island*",
  krieg: "krieg* soldat* front schützengraben* granate* offizier* general* regiment* schlacht* truppe* bataillon* armee* kanone* leutnant* feldzug* kaiser* kompagnie* kompanie* lazarett* artillerie* gefallenen soldier* army battle* trench*",
  kochen: "zutaten* esslöffel* teelöffel* eßlöffel* kochlöffel* gramm backofen* ofen pfanne* topf rühr* schneebesen* mehl butter zucker salz pfeffer zwiebel* kochen koche kocht gekocht* braten* backen gebacken* teig* eier eigelb* eiweiß sahne* rahm suppe* sauce* soße* würz* minuten servier* schmor* köcheln* petersilie* recipe* tablespoon* teaspoon* oven stir* flour",
  ratgeber: "tipp tipps ratschl* übung* übe übst schritt schritte gewohnheit* ziel ziele erfolg* erreichen gesund* ernähr* schlaf* stress* achtsam* selbstvertrauen* motivation* vermeide* vermeiden empfehl* empfiehlt hilft helfen hilfreich* sollten solltest versuche versuchen probiere* beachte* beachten achte achten lerne lernen ändern methode* strategie* alltag* anleitung* körper* bewegung* beziehung* täglich* wichtig* nutze nutzen plane planen checkliste* habit* goal* tips exercise* avoid* should* improve* healthy*",
  wissen: "untersuch* ergebnis* studie* studien theorie* begriff* hypothese* analyse* methode* experiment* messung* entwicklung* wissenschaft* forsch* erkenntnis* zusammenhang* bedeutung* funktion* struktur* prozess* system* faktor* gattung* arten zelle* molekül* energie* gesetz gesetze erscheinung* wirkung* ursache* verhältnis* beobachtung* gemäß bzw beziehungsweise demnach folglich insbesondere vermittelst bestandteil* eigenschaft* gesellschaft* wirtschaft* politisch* bevölkerung* durchschnitt* jahrhundert* statistik* research* theory* hypothesis* analysis* species* evidence function* structure* process*",
  denken: "vernunft* philosoph* metaphys* seele* moral* tugend* erkenntnis* wahrheit* dasein* wesen freiheit* wille willen verstand* idee ideen sinnlich* geist geistes bewußtsein* bewusstsein* transzendent* ethik* sittlich* menschheit* notwendigkeit* anschauung* denken denker* urteil* reason* philosophy* virtue* existence* consciousness*",
  glaube: "gott gottes herrn jesus christus christi heilig* gebet* bete beten sünde* sünder* kirche* evangeli* bibel* psalm* segen segne* gnade* erlös* apostel* prophet* amen glaube glauben prediger* himmelreich* seligkeit* buße engel* god lord jesus christ holy prayer* church gospel*",
  recht: "paragraph* vertrag* vertragspartei* verordnung* gesetzgeb* haftung* klage* kläger* beklagte* gericht* rechtsprech* urteil* bundesgericht* bundesgesetz* satzung* kündig* vermieter* mieter* auftraggeber* auftragnehmer* vereinbar* verpflicht* schadensersatz* frist* anspruch* ansprüche zustimmung* absatz abs satz geltend* rechtlich* verein zuständig* bestimmung* contract* liability* party parties clause* hereby pursuant",
  nachricht: "minister* ministerin regierung* bundesregierung* bundeskanzler* kanzler* präsident* sprecher sprecherin mitteil* mitgeteilt* mitteilte prozent millionen milliarden unternehmen* konzern* partei* wahl wahlen gestern heute dienstag montag mittwoch donnerstag freitag agentur* laut dpa berichte* bericht* demonstr* behörde* polizei* opposition* abgeordnete* government* president* minister* percent million billion announced reported spokes*",
  leben: "geboren geburt kindheit* jugendzeit* jugendjahre* schulzeit* eltern vater mutter studium studier* lebenslauf* erinner* universität* gymnasium* heirat* lebte starb biograph* biograf* memoiren* lebensjahr* ernannt* berufen werk werke reise reisen freundschaft* lehrer* karriere* born childhood* memoir* biography* career* university*",
  geschaeft: "geehrte* geehrter grüße* grüßen freundlich* anbei rechnung* angebot* termin* rückmeldung* betreff bitte anfrage* bestellung* lieferung* unterlagen* kunde kunden projekt* besprechung* e-mail telefonisch dear sincerely regards invoice* attached meeting* please",
  natur: "wald wälder* meer see wellen wind wiese* wiesen himmel* wolke* blume* blumen berg berge bäume baum vogel vögel mond sterne abend* abendlicht dämmer* nebel* regen schnee fluss fluß bach garten duft* licht stille still ruhig* ruhe sanft* leise atem* atmen gelassen* friedlich* forest* sea waves wind meadow* gentle quiet calm breath* moon stars",
  humor: "lachte lachen gelächter* lustig* witz* komisch* spaß* scherz* grinst* grinste* kicher* albern* blöd* verrückt* peinlich* dumm* ulkig* vergnüg* heiter* fröhlich* drollig* possier* laugh* funny joke* silly grin* giggl*",
  trauer: "tod tot tote starb sterben gestorben* träne* weinte weinen verlust* trauer* traurig* abschied* begräbnis* einsam* verzweif* schmerz* kummer* grab witwe* elend* schluchz* klage* wehmut* schwermut* death dead died tears grief* mourn* lonely sorrow* wept",
  spannung: "plötzlich* dunkel* dunkelheit* schatten* angst* zitter* zittert* lautlos* lauer* schlich schleich* knarr* erstarr* herzschlag* geheimnis* drohen* drohte* schrei schrie blut* blutig* panik* hastig* keuch* flüster* verschwand* verschwunden* totenstill* atemlos* suddenly shadow* fear* whisper* blood* trembl* secret* threat* panic*",
  gefuehl: "gefühl* seele* glück* glücklich* hass* haß schicksal* leidenschaft* verrat* verraten* schuld* reue* vergeb* stolz* zorn* wut wütend* bitter* hoffnung* sehn* fate* heart* hatred guilt* betray*"
};
const EXACT = new Map(), STEM = new Map(), CATS = Object.keys(LEX);
CATS.forEach((c, ci) => LEX[c].split(" ").forEach(w => { const st = w.endsWith("*"), k = st ? w.slice(0, -1) : w, m = st ? STEM : EXACT; const a = m.get(k) || []; if(!a.includes(ci)) a.push(ci); m.set(k, a); }));
const stemCache = new Map();
function catsOf(w){
  let r = stemCache.get(w); if(r !== undefined) return r;
  r = EXACT.get(w) || null;
  if(!r) for(let n = Math.min(w.length, 16); n >= 4; n--){ const a = STEM.get(w.slice(0, n)); if(a){ r = a; break; } }
  if(stemCache.size > 60000) stemCache.clear();
  stemCache.set(w, r); return r;
}
const SAYV = "sagte|sprach|fragte|rief|antwortete|erwiderte|flüsterte|meinte|murmelte|schrie|entgegnete|versetzte|brummte|lachte|seufzte|stammelte|stotterte|befahl|bat|erklärte|hauchte|zischte|knurrte|fuhr|begann|unterbrach|wiederholte|ergänzte|fügte|wollte|bemerkte|nickte|kicherte|jammerte|brüllte|raunte|stöhnte|gestand|behauptete|drängte|warnte|dachte|gab|sagt|fragt|ruft|antwortet|erwidert|flüstert|meint|murmelt|schreit|entgegnet|lacht|seufzt|erklärt|said|asked|cried|replied|whispered|shouted|answered|muttered|murmured|says|asks";
const SAY = new RegExp("(?:^|[^\\p{L}])(" + SAYV + ")(?=$|[^\\p{L}])", "u");
const words = t => t.match(/\p{L}+(?:-\p{L}+)*/gu) || [];

// everything that can be counted in one pass over the text
function measure(text){
  const n = text.length; let parts;
  if(n <= 600000) parts = [text];
  else { parts = []; const k = 40, w = 15000; for(let i = 0; i < k; i++){ let a = Math.floor((n - w) * i / (k - 1)); const nl = text.indexOf("\n", a); if(i && nl > 0 && nl < a + 2000) a = nl; parts.push(text.slice(a, a + w)); } }
  const f = {cats: new Float64Array(CATS.length), w: 0, sent: 0, sentW: 0, longS: 0, shortS: 0, q: 0, ex: 0, quoteC: 0, c: 0, ich: 0, er: 0, sie: 0, wir: 0, du: 0, formal: 0, man: 0, nominal: 0, past: 0, pres: 0, digits: 0, cite: 0, verse: 0, play: 0, lines: 0, paras: 0, say: 0, imp: 0, passive: 0, greet: 0, diary: 0, uniq: new Set(), distinct: CATS.map(() => new Set()), herIch: 0, hisIch: 0};
  const dir = quoteDir(text), speakers = new Map();
  for(const part of parts) for(const para of paragraphs(part)){
    const lines = para.raw.split("\n"); f.paras++; f.lines += lines.length; f.c += para.raw.length;
    if(isVerse(lines.map(l => l.trim())) && lines.length >= 3) f.verse += para.raw.length;
const pm = para.raw.match(/^(\p{Lu}[\p{Lu} .]{2,24})\n/u) || para.raw.match(/^(\p{Lu}{3,24})$/u) || para.raw.match(/^([=*~_]?\p{L}[\p{L}. ]{1,24}[=*~_]?)\s*(?:\([^)]{2,160}\)\s*)?[.:][=*~_]?\s+\S/u); if(pm){ const k = pm[1].replace(/[=*~_.]/g, "").trim(); speakers.set(k, (speakers.get(k) || 0) + 1); }
    const spans = quoteSpans(para.raw.replace(/\s*\n\s*/g, " "), dir);
    for(const sp of spans){
      if(sp.q){ f.quoteC += sp.t.length; if(/[?!]/.test(sp.t)) f.q += 0.3; }
      const ss = sp.t.split(/(?<=[.!?…])["“”»«)]*\s+/);
      for(const s of ss){
        const ws = words(s); if(!ws.length) continue;
        f.sent++; f.sentW += ws.length; if(ws.length > 28) f.longS++; if(ws.length < 7) f.shortS++;
        if(/\?/.test(s)) f.q++; if(/!/.test(s)) f.ex++;
        for(let i = 0; i < ws.length; i++){
          const W = ws[i], w = W.toLowerCase(); f.w++; if(f.w < 60000) f.uniq.add(w);
          const cs = catsOf(w); if(cs) for(const c of cs){ f.cats[c]++; f.distinct[c].add(w.slice(0, 7)); }
          if(!sp.q){
            switch(w){
              case "ich": case "mir": case "mich": case "mein": case "meine": case "meinen": case "meiner": case "meinem": f.ich++; break;
              case "er": case "ihm": case "ihn": case "seine": case "sein": case "seinen": case "seiner": case "his": case "he": case "him": f.er++; break;
              case "sie": case "ihr": case "ihre": case "ihren": case "ihrer": case "ihnen": case "she": case "her": if(i && /^[SI]/.test(W)) f.formal++; else f.sie++; break;
              case "wir": case "uns": case "unser": case "unsere": case "we": f.wir++; break;
              case "du": case "dir": case "dich": case "dein": case "deine": case "deinen": case "you": case "your": f.du++; break;
              case "man": f.man++; break;
              case "war": case "waren": case "hatte": case "hatten": case "ging": case "kam": case "stand": case "sah": case "lag": case "saß": case "wurde": case "konnte": case "mußte": case "musste": case "wollte": case "ließ": case "was": case "had": case "were": case "went": case "came": f.past++; break;
              case "ist": case "sind": case "hat": case "haben": case "wird": case "werden": case "kann": case "muß": case "muss": case "können": case "soll": case "is": case "are": case "can": f.pres++; break;
            }
            if(w.length > 5 && /(?:ung|ungen|heit|keit|heiten|keiten|tion|tionen|ismus|ität|schaft|tät|ment)$/.test(w)) f.nominal++;
          }
        }
        if(!sp.q){
          if(SAY.test(s)) f.say++;
          if(/(?:wird|werden|wurde|wurden|worden)\b.{0,80}\b(?:ge\p{L}+t|ge\p{L}+en|\p{L}+iert)\b/u.test(s)) f.passive++;
          if(/^(?:Nehmen|Achten|Versuchen|Denken|Stellen|Schreiben|Legen|Machen|Setzen|Beginnen|Vermeiden|Probieren|Atmen|Überlegen|Planen|Lassen|Verwenden|Beachten|Nutzen|Halten|Geben|Achte|Versuche|Schreibe|Nimm|Stell|Mach|Atme|Frage|Denk|Überlege|Lass|Gib|Man nehme|Man nimmt|Take|Try|Make|Add|Avoid|Use)\b/.test(s.trim())) f.imp++;
          if(/(?:^|\P{L})(?:ich|mir|mich)(?:\P{L})/iu.test(s)){ if(/mein(?:em|en|er)? (?:Mann|Gatte|Ehemann|Freund|Verlobte[rn]?)\b|als (?:Frau|Mädchen|Mutter|Tochter)\b|ich (?:bin|war) (?:eine|die) /i.test(s)) f.herIch++; if(/meine[rn]? (?:Frau|Gattin|Ehefrau|Freundin|Verlobte|Braut)\b|als (?:Mann|Junge|Knabe|Vater|Sohn)\b|ich (?:bin|war) (?:ein|der) /i.test(s)) f.hisIch++; }
        }
      }
    }
    f.digits += (para.raw.match(/\d+/g) || []).length;
    f.cite += (para.raw.match(/\[\d{1,3}\]|\(\d{4}\)|\bvgl\.|\bet al\.|\bebd\.|\ba\. ?a\. ?O\.|\bS\. ?\d|\bAbb\. ?\d|\bBd\. |§/g) || []).length;
    if(/^(?:Sehr geehrte|Liebe[rs]? |Hallo |Dear |Mein[e]? (?:liebe|teure))/.test(para.raw) && para.raw.length < 90) f.greet++;
    if(/^(?:(?:Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag)[,.]?\s|(?:den )?\d{1,2}\. ?(?:[A-ZJ][a-zä]+)\.?(?: \d{4})?\.?$)/.test(para.raw) && para.raw.length < 60) f.diary++;
  }
  speakers.forEach(n => { if(n >= 4) f.play += n; });
  return f;
}
const BASE = {krimi: 0.45, horror: 0.9, fantasy: 0.35, scifi: 0.05, liebe: 1.7, kinder: 1.3, abenteuer: 1.9, krieg: 0.9, kochen: 0.6, ratgeber: 2.5, wissen: 1.7, denken: 2.3, glaube: 2.3, recht: 0.6, nachricht: 1.3, leben: 2.6, geschaeft: 0.35, natur: 4.4, humor: 1.1, trauer: 1.9, spannung: 2.4, gefuehl: 2.8};
const KINDS = {
  krimi:     {label: "Krimi", style: "tense", fiction: true},
  horror:    {label: "Schauergeschichte", style: "horror", fiction: true},
  fantasy:   {label: "Fantasy", style: "epic", fiction: true},
  scifi:     {label: "Science-Fiction", style: "narr", fiction: true},
  liebe:     {label: "Liebesgeschichte", style: "romance", fiction: true},
  kinder:    {label: "Kindergeschichte oder Märchen", style: "kids", fiction: true},
  abenteuer: {label: "Abenteuergeschichte", style: "action", fiction: true},
  krieg:     {label: "Kriegs- oder Geschichtsroman", style: "drama", fiction: true},
  humor:     {label: "Heitere Geschichte", style: "happy", fiction: true},
  drama:     {label: "Bewegende Geschichte", style: "drama", fiction: true},
  roman:     {label: "Roman oder Erzählung", style: "narr", fiction: true},
  theater:   {label: "Theaterstück", style: "drama", fiction: true},
  gedicht:   {label: "Gedichte", style: "calm", fiction: false},
  leben:     {label: "Lebenserinnerungen", style: "narr", fiction: false},
  reise:     {label: "Reisebericht", style: "narr", fiction: false},
  ratgeber:  {label: "Ratgeber", style: "calm", fiction: false},
  kochen:    {label: "Kochbuch", style: "fact", fiction: false},
  wissen:    {label: "Sachbuch", style: "fact", fiction: false},
  denken:    {label: "Philosophie und Gedanken", style: "calm", fiction: false},
  glaube:    {label: "Religiöser Text", style: "calm", fiction: false},
  recht:     {label: "Vertrag oder Rechtstext", style: "fact", fiction: false},
  nachricht: {label: "Nachricht oder Artikel", style: "fact", fiction: false},
  geschaeft: {label: "Brief oder geschäftlicher Text", style: "fact", fiction: false},
  entspannung: {label: "Ruhiger Text zum Entspannen", style: "calm", fiction: false}
};
// words in title, file name or e-book subject that say it outright
const HINTS = [
  ["krimi", /\b(krimi\w*|kriminalroman|thriller|detektiv\w*|crime|mystery)\b/i], ["horror", /\b(horror|grusel\w*|gespenster\w*|schauer\w*|ghost stories)\b/i],
  ["fantasy", /\b(fantasy|high fantasy)\b/i], ["scifi", /\b(science[- ]?fiction|sci-?fi|zukunftsroman)\b/i], ["liebe", /\b(liebesroman\w*|romance|love stories|new adult)\b/i],
  ["kinder", /\b(märchen\w*|kinderbuch\w*|kindergeschichte\w*|gute[- ]?nacht[- ]?geschichte\w*|fairy tales|juvenile fiction|children'?s)\b/i],
  ["kochen", /\b(koch-?buch|kochbücher|backbuch|rezepte|cooking|cookbook)\b/i], ["ratgeber", /\b(ratgeber|selbsthilfe|self-?help|lebenshilfe|anleitung|leitfaden)\b/i],
  ["gedicht", /\b(gedichte|lyrik|poetry|poems|sonette|balladen)\b/i], ["theater", /\b(drama in|trauerspiel|lustspiel|schauspiel|komödie in|tragödie|theaterstück|ein stück in)\b/i],
  ["leben", /\b(autobiogra\w*|biogra\w*|memoiren|lebenserinnerungen|tagebuch|biography|aus meinem leben|mein leben)\b/i], ["wissen", /\b(sachbuch|lehrbuch|wissenschaft\w*|studie|science|history|geschichte der|geschichte des|handbuch|einführung in|grundlagen|bachelorarbeit|masterarbeit|dissertation)\b/i],
  ["roman", /\b(roman|novelle|erzählung\w*|novel|fiction)\b/i], ["recht", /\b(vertrag|agb|satzung|gesetz|verordnung|datenschutz\w*)\b/i], ["denken", /\b(philosophie|philosophy|ethik)\b/i], ["glaube", /\b(bibel|gebet\w*|predigt\w*|andacht\w*|bible|religion)\b/i], ["reise", /\b(reisebericht\w*|reise nach|reisen in|travel)\b/i]
];
function classify(f, meta){
  const w = Math.max(1, f.w), pk = x => x / w * 1000, c = {}, conf = Math.min(1, w / 900);
  CATS.forEach((k, i) => { c[k] = pk(f.cats[i]) * Math.min(1, 0.35 + f.distinct[i].size / (w > 3000 ? 14 : 7)); });
  const s = {
    dialog: f.quoteC / Math.max(1, f.c), sl: f.sentW / Math.max(1, f.sent), nominal: pk(f.nominal), past: pk(f.past), pres: pk(f.pres), ich: pk(f.ich), er: pk(f.er), sie: pk(f.sie), du: pk(f.du), formal: pk(f.formal), man: pk(f.man),
    digits: pk(f.digits), cite: pk(f.cite), verse: f.verse / Math.max(1, f.c), play: f.play / Math.max(1, f.paras), say: f.say / Math.max(1, f.sent), imp: f.imp / Math.max(1, f.sent), q: f.q / Math.max(1, f.sent), ex: f.ex / Math.max(1, f.sent), shortS: f.shortS / Math.max(1, f.sent), longS: f.longS / Math.max(1, f.sent), passive: f.passive / Math.max(1, f.sent), wir: pk(f.wir)
  };
  // telling a story or explaining something?
  const tell = 0.9 * clamp(s.dialog / 0.18, 0, 1.6) + 0.10 * clamp(s.past - s.pres * 0.6, -14, 20) + 0.045 * clamp(s.er + s.sie, 0, 55) + 7 * clamp(s.say, 0, 0.15)
    + 0.012 * clamp(s.ich, 0, 50) - 0.085 * clamp(s.nominal - 8, 0, 40) - 0.05 * clamp(s.digits, 0, 30) - 0.35 * clamp(s.cite, 0, 6) - 0.035 * clamp(s.formal, 0, 30) - 6 * clamp(s.imp, 0, 0.2) - 0.06 * clamp(c.wissen - 4, 0, 30) - 1.2;
  // how much more often a topic turns up than in an ordinary novel, in doublings
  const L = {}; CATS.forEach(k => { L[k] = Math.log2((c[k] + 0.6) / (BASE[k] + 0.6)); });
  const up = (k, w) => w * clamp(L[k], -1.5, 3.2), sc = {}, fic = clamp(tell, -3, 3), exp = -fic;
  sc.roman = 1.5 + fic;
  sc.krimi = fic + 0.35 + up("krimi", 1.0) + up("spannung", 0.15) - up("recht", 0.2) - up("kinder", 0.2);
  sc.horror = fic + 0.3 + up("horror", 0.75) + up("spannung", 0.45) - up("glaube", 0.15) - up("kinder", 0.3);
  sc.fantasy = fic + 0.1 + up("fantasy", 0.85) - up("kinder", 0.35) - up("liebe", 0.1);
  sc.scifi = fic + 0.2 + up("scifi", 0.95);
  sc.liebe = fic + 0.25 + up("liebe", 1.0) + up("gefuehl", 0.25) - up("kinder", 0.15) - up("abenteuer", 0.15);
  sc.kinder = fic + 0.35 + up("kinder", 0.85) + up("fantasy", 0.3) + up("leben", 0.15) + (s.sl < 17 ? 0.15 : -0.2) + (/\bes war(?:en)? einmal\b|once upon a time/i.test(meta.sample || "") ? 1.6 : 0);
  sc.abenteuer = fic + 0.2 + up("abenteuer", 1.0) + up("spannung", 0.1) - up("krieg", 0.15);
  sc.krieg = fic + 0.1 + up("krieg", 0.75) + up("abenteuer", 0.15);
  sc.humor = fic + 0.2 + up("humor", 1.0) + s.ex * 1.5 - up("trauer", 0.3);
  sc.drama = fic + 0.2 + up("trauer", 0.9) + up("gefuehl", 0.4) - up("humor", 0.2) - up("kinder", 0.2);
  sc.wissen = 1.5 + exp + up("wissen", 0.25) + 0.15 * clamp(s.cite, 0, 6) + 0.01 * s.nominal;
  sc.denken = 0.75 + exp + up("denken", 0.8) - 0.15 * clamp(s.digits, 0, 12);
  sc.glaube = 0.6 + exp * 0.55 + up("glaube", 1.0);
  sc.ratgeber = 0.9 + exp * 0.8 + up("ratgeber", 0.85) + 0.03 * clamp(s.formal + s.du, 0, 40) + 12 * clamp(s.imp, 0, 0.15) - up("recht", 0.4) - up("nachricht", 0.3) - 0.25 * clamp(s.cite, 0, 6) - up("denken", 0.3) - 0.015 * s.nominal;
  sc.kochen = -0.6 + exp * 0.5 + up("kochen", 1.5);
  sc.recht = 0.2 + exp * 0.8 + up("recht", 1.0) + (/§|Vertragspartei|Auftragnehmer/.test(meta.sample || "") ? 0.8 : 0);
  sc.nachricht = 0.2 + exp * 0.7 + up("nachricht", 1.1) + (w > 15000 ? -2.5 : 0.3) - up("recht", 0.2);
  sc.leben = 0.5 + up("leben", 0.6) + 0.06 * clamp(s.ich - 4, 0, 36) + 0.06 * clamp(s.digits, 0, 20) + (s.ich > 14 && s.dialog < 0.13 && s.digits > 3 ? 0.9 : 0) - 6 * s.dialog - up("wissen", 0.15) - 0.05 * clamp(s.du, 0, 20) + (f.diary > 5 ? 1.5 : 0) + clamp(1.2 - Math.abs(tell) * 0.35, -1, 1.2);
  sc.reise = -0.2 + up("abenteuer", 0.35) + up("natur", 0.3) + 0.03 * clamp(s.ich + s.wir, 0, 36) + 0.07 * clamp(s.digits, 0, 20) - 6 * s.dialog - up("gefuehl", 0.4) + clamp(1.3 - Math.abs(tell) * 0.35, -1, 1.3) - 0.1 * clamp(s.cite, 0, 10) - up("leben", 0.2);
  sc.geschaeft = (w < 1500 ? 0.3 : -3) + exp * 0.6 + up("geschaeft", 0.7) + (f.greet ? 3 : 0) - up("recht", 0.3);
  sc.entspannung = (w < 9000 ? 0.9 : -2.5) + up("natur", 0.9) - up("spannung", 0.5) - 4 * s.dialog - up("trauer", 0.4) - up("kinder", 0.5) - 0.06 * clamp(s.er, 0, 30) - up("ratgeber", 0.2) - up("wissen", 0.4) - up("abenteuer", 0.3);
  sc.gedicht = s.verse > 0.45 ? 3.5 + 6 * (s.verse - 0.45) + Math.max(0, fic) : -2;
  sc.theater = s.play > 0.35 && s.dialog < 0.3 ? 4.5 + 4 * (s.play - 0.35) + Math.max(0, fic) : -2;
  if(s.play > 0.4) sc.gedicht -= 3;
  const hintText = [meta.title, (meta.subjects || []).join(" "), (meta.desc || "").slice(0, 600)].filter(Boolean).join(" · ");
  let hinted = null;
  if(hintText) HINTS.forEach(([k, re]) => { if(re.test(hintText)){ sc[k] += (meta.subjects || []).some(x => re.test(x)) ? 3 : 1.6; hinted = hinted || k; } });
  const rank = Object.keys(sc).sort((a, b) => sc[b] - sc[a]), kind = rank[0];
  const gap = sc[kind] - sc[rank[1]];
  return {kind, rank, sc, c, s, L, tell, sure: clamp(0.45 + gap * 0.28, 0.3, 0.97) * (0.55 + 0.45 * conf), hinted: hinted === kind};
}
const pickTop = (o, ks) => ks.slice().sort((a, b) => o[b] - o[a])[0];

/* the whole book → what it is, how it is written, how it feels, and how it should be read */
function analyse(text, meta){
  meta = Object.assign({}, meta || {}, {sample: (text || "").slice(0, 4000)});
  const f = measure(text || ""), r = classify(f, meta), {c, s, L} = r, K = KINDS[r.kind];
  const fiction = K.fiction, style = [];
  // ---- writing style in plain words
  if(r.kind === "gedicht") style.push("in Versen");
  else if(r.kind === "theater") style.push("in Rollen und Dialogen");
  else {
    if(fiction || r.kind === "leben" || r.kind === "reise") style.push(s.ich > 14 && s.ich > (s.er + s.sie) * 0.45 ? "Ich-Erzählung" : "aus der Er/Sie-Perspektive erzählt");
    if(s.sl > 23 || s.longS > 0.28) style.push("lange, verschachtelte Sätze"); else if(s.sl < 10.5) style.push("kurze, klare Sätze"); else style.push("gut fließende Sätze");
    if(s.dialog > 0.3) style.push("viel wörtliche Rede"); else if(fiction && s.dialog < 0.05) style.push("kaum Dialoge");
    if(!fiction && s.nominal > 32 && f.w > 300) style.push("fachlich und dicht"); else if(!fiction && (s.formal + s.du) > 9) style.push("spricht dich direkt an");
    if(c.natur > 11 && !["recht", "wissen", "kochen"].includes(r.kind)) style.push("bildhaft");
  }
  // ---- mood
  const M = {tense: L.spannung * 0.9 + Math.max(0, L.horror) * 0.35 + Math.max(0, L.krimi) * 0.2, sad: L.trauer * 1.1, happy: L.humor * (r.kind === "humor" ? 1 : /^(krimi|thriller|horror|drama)$/.test(r.kind) ? 0.4 : 0.75) + s.ex, calm: L.natur * 1.15 - Math.max(0, L.spannung) * 0.4, warm: L.liebe * 0.9 + Math.max(0, L.gefuehl) * 0.2, lively: L.abenteuer * 0.8 + s.ex * 2 - (s.sl > 18 ? 0.3 : 0)};
  const topM = pickTop(M, Object.keys(M));
  let mood = M[topM] > 0.55 ? topM : "even";
  if(["wissen", "recht", "nachricht", "kochen", "geschaeft"].includes(r.kind)) mood = "even";
  const moodText = {tense: "spannungsvoll", sad: "ernst und wehmütig", happy: "heiter", calm: "ruhig und stimmungsvoll", warm: "warm und gefühlvoll", lively: "lebhaft", even: fiction ? "ausgeglichen" : "sachlich und klar"}[mood];
  // ---- base delivery
  let st = K.style;
  if(r.kind === "roman" || r.kind === "leben" || r.kind === "scifi" || r.kind === "reise") st = {tense: "tense", sad: "drama", calm: "calm", warm: "romance"}[mood] && r.kind === "roman" ? {tense: "tense", sad: "drama", calm: "calm", warm: "romance"}[mood] : (mood === "calm" ? "calm" : "narr");
  if(r.kind === "gedicht") st = mood === "sad" ? "sad" : mood === "happy" ? "happy" : "calm";
  if(r.kind === "abenteuer" && s.sl > 20) st = "narr";
  // ---- who tells it
  let person = s.ich > 14 && s.ich > (s.er + s.sie) * 0.45 ? "ich" : "er", gender = null, gWhy = "";
  if(person === "ich" && f.herIch + f.hisIch >= 3){ if(f.herIch > f.hisIch * 1.8){ gender = "f"; gWhy = "eine Frau erzählt"; } else if(f.hisIch > f.herIch * 1.8){ gender = "m"; gWhy = "ein Mann erzählt"; } }
  else if(fiction && person === "er" && f.w > 1500){ const t = s.er + s.sie; if(s.sie > t * 0.64){ gender = "f"; gWhy = "es geht vor allem um eine Frau"; } else if(s.er > t * 0.70){ gender = "m"; gWhy = "es geht vor allem um einen Mann"; } }
  // ---- tempo: dense text needs time, lively text may run
  let tempo = 1;
  if(s.sl > 23) tempo -= 0.04; if(!fiction && s.nominal > 32) tempo -= 0.03; if(["gedicht", "entspannung", "glaube", "denken"].includes(r.kind)) tempo -= 0.04; if(r.kind === "kinder") tempo -= 0.03; if(r.kind === "nachricht") tempo += 0.03; if(mood === "lively" && s.sl < 15) tempo += 0.02;
  return {v: 1, kind: r.kind, label: K.label, second: r.rank[1], sure: +r.sure.toFixed(2), fiction, style: st, styleText: style.join(", "), mood, moodText, person, gender, gWhy, tempo: +clamp(tempo, 0.9, 1.06).toFixed(2), dialog: +s.dialog.toFixed(3), dbg: {s, c, sc: r.sc, tell: r.tell}};
}

// ---- mood of single passages, relative to the book itself
const PM = {tense: ["spannung", "horror"], drama: ["trauer", "gefuehl"], action: ["abenteuer"], happy: ["humor"], romance: ["liebe"], calm: ["natur"]};
const PMI = Object.keys(PM).map(k => [k, PM[k].map(c => CATS.indexOf(c))]);
function passageMoods(segs, book){
  const n = segs.length ? segs[segs.length - 1].p + 1 : 0, out = new Array(segs.length).fill(book.style);
  if(!book.fiction || book.kind === "kinder" || n < 6) return out;
  const cnt = Array.from({length: n}, () => null);
  segs.forEach(sg => { const a = cnt[sg.p] || (cnt[sg.p] = {w: 0, m: new Float64Array(PMI.length)}); words(sg.text).forEach(x => { a.w++; const cs = catsOf(x.toLowerCase()); if(cs) PMI.forEach(([, ids], j) => { if(ids.some(i => cs.includes(i))) a.m[j]++; }); }); });
  const tot = {w: 0, m: new Float64Array(PMI.length)}; cnt.forEach(a => { if(a){ tot.w += a.w; a.m.forEach((v, j) => { tot.m[j] += v; }); } });
  const byP = new Array(n).fill(null);
  for(let p = 0; p < n; p++){   // about 120 words around each paragraph, so the mood changes in waves and never flickers
    let w = 0, a = p, b = p; const m = new Float64Array(PMI.length); const add = q => { const x = cnt[q]; if(x){ w += x.w; x.m.forEach((v, j) => { m[j] += v; }); } };
    add(p); while(w < 120 && (a > 0 || b < n - 1) && b - a < 14){ if(a > 0) add(--a); if(b < n - 1) add(++b); }
    let best = null, bz = 2.6;
    PMI.forEach(([k], j) => { const exp = Math.max(0.4, tot.m[j] / Math.max(1, tot.w) * w), z = (m[j] - exp) / Math.sqrt(exp); if(m[j] >= 4 && z > bz){ bz = z; best = k; } });
    byP[p] = best;
  }
  segs.forEach((sg, i) => { if(byP[sg.p]) out[i] = byP[sg.p]; });
  return out;
}

// ============================================================ who is speaking
const NF = " anna maria marie sophie sofia emma lena laura julia lisa sarah sara hannah hanna clara klara eva elisabeth elise luise louise johanna katharina charlotte lotte greta grete gretel heidi helene ida frieda martha marta mathilde pauline agnes rosa rosalie susanne sabine petra monika karin ursula ingrid renate gisela brigitte andrea claudia nicole stefanie christine christina kristina barbara birgit silke anja tanja nina lea mia lilly lilli lily emilia amelie antonia theresa therese veronika verena melanie jessica jennifer nadine sandra simone ruth rebecca rahel judith miriam esther erika edith elsa else ella olga natascha katja irina vera alice jane mary kate elizabeth margaret lucy grace ann anne annie susan helen nora carla paula franziska gertrud hedwig hilde hildegard magdalena margarete gerda wendla effi jenny rose hermine ginny luna bella chloe zoe isabelle isabel juliette madeleine camille maja leonie marlene marianne dorothea ottilie adele adelheid amalie lucie tony berta bertha emilie eleonore henriette friederike wilhelmine caroline karoline cäcilie ";
const NM = " hans peter paul karl carl fritz franz heinrich wilhelm friedrich otto max moritz georg johann johannes josef joseph jakob michael thomas martin andreas stefan stephan christian markus frank klaus jürgen uwe bernd dieter günter werner helmut walter wolfgang rolf ralf ludwig leo leon lukas luca felix jonas jan tim tom ben finn noah elias paul anton emil oskar oscar gustav hermann ernst robert richard rudolf kurt erich alfred albert arthur adam alexander sebastian tobias daniel david simon philipp philip florian fabian dominik patrick kevin marco mario matthias manfred gerhard hubert konrad kaspar caspar theodor viktor victor vincent jack john james george henry harry ron william bill bob charles edward sam frodo sherlock watson jean pierre louis marcel jacques andré alexej iwan ivan boris sergej dimitri nikolai igor gregor josef christoph christopher eduard edgar edmund ferdinand gottfried gottlieb julius justus kai lars nils ole olaf sven torsten volker winfried bruno detlev egon eugen gabriel hugo innstetten ";
const F_NOUN = /^(frau|dame|mutter|mama|tochter|schwester|tante|großmutter|oma|mädchen|königin|prinzessin|fürstin|gräfin|baronin|hexe|fee|magd|witwe|braut|freundin|nichte|cousine|lehrerin|ärztin|kommissarin|chefin|nachbarin|wirtin|alte|kleine|junge|blonde|\p{L}{3,}in)$/iu;
const M_NOUN = /^(mann|herr|vater|papa|sohn|bruder|onkel|großvater|opa|junge|knabe|bub|könig|prinz|fürst|graf|baron|zauberer|ritter|knecht|bauer|müller|soldat|offizier|hauptmann|kapitän|kommissar|inspektor|doktor|arzt|professor|lehrer|pfarrer|richter|wirt|diener|freund|neffe|vetter|nachbar|chef|alte|fremde|kleine|jäger|förster|schneider|wolf|bär|fuchs|igel|hund|räuber|wächter|polizist|kellner|fahrer|\p{L}{4,}er)$/iu;
function nameGender(name, learnt){
  const k = name.toLowerCase(); if(NF.includes(" " + k + " ")) return "f"; if(NM.includes(" " + k + " ")) return "m";
  const l = learnt && learnt.get(name); if(l && l.f + l.m >= 3){ if(l.f > l.m * 1.7) return "f"; if(l.m > l.f * 1.7) return "m"; }
  if(/[^aeiou](a|ia|ine|ette|chen)$/.test(k)) return "f"; return null;
}
const NOT_NAME = /^(Der|Die|Das|Ein|Eine|Er|Sie|Es|Ich|Wir|Ihr|Du|Und|Aber|Da|Dann|Doch|Jetzt|Nun|So|Als|Wenn|Was|Wie|Wo|Warum|Ja|Nein|Herr|Frau|Herrn|In|Auf|Mit|Von|Zu|Im|Am|An|Nach|Vor|Bei|Man|Nur|Noch|Nicht|Mein|Meine|Sein|Seine|Ihre|Dieser|Diese|Dieses|Alle|Keiner|Jemand|Niemand|Endlich|Plötzlich|Wieder|Gott)$/;
// one pass over the book: gives every spoken line a role (f, m, d = unknown, i = the narrator speaking) and, where possible, a name
function castRoles(segs){
  const roles = new Array(segs.length).fill("n"), who = new Array(segs.length).fill(null), learnt = new Map();
  if(!segs.some(s => s.q)) return {roles, who, people: []};
  // learn from the text whether a name is a he or a she
  segs.forEach(s => { if(s.q) return; const re = /(?<![\p{L}])(\p{Lu}\p{Ll}{2,14})(?=[^\p{L}])([^.!?]{0,70})/gu; let m; while((m = re.exec(s.text))){ if(NOT_NAME.test(m[1])) continue; const a = (m[2].match(/\b(?:sie|ihr|ihre[nmrs]?|she|her)\b/) || [])[0], b = (m[2].match(/\b(?:er|ihm|ihn|sein|seine[nmrs]?|he|his|him)\b/) || [])[0]; if(!a === !b) continue; const l = learnt.get(m[1]) || {f: 0, m: 0}; if(a) l.f++; else l.m++; learnt.set(m[1], l); } });
  // "Kommissarin Brandt", "Herr Keller": a title settles it
  const TI = /(?<!\p{L})(Frau|Fräulein|Mrs\.?|Miss|Tante|Schwester|\p{Lu}\p{Ll}{3,}in|Herrn?|Mr\.?|Onkel|Bruder|Kommissar|Inspektor|Kapitän|Hauptmann|Pfarrer|Graf|Baron)\s+(\p{Lu}\p{Ll}{2,16})(?!\p{L})/gu;
  segs.forEach(s => { let m; TI.lastIndex = 0; while((m = TI.exec(s.text))){ if(NOT_NAME.test(m[2])) continue; const l = learnt.get(m[2]) || {f: 0, m: 0}; if(/^(Frau|Fräulein|Mrs|Miss|Tante|Schwester)|in$/.test(m[1])){ l.f += 4; if(/^(Frau|Mrs)/.test(m[1])) l.tf = (l.tf || 0) + 1; } else { l.m += 4; if(/^(Herr|Mr)/.test(m[1])) l.tm = (l.tm || 0) + 1; } learnt.set(m[2], l); } });
  // with a Herr and a Frau of the same name the title says nothing about the bare name; in print that is nearly always the man
  learnt.forEach(l => { if(l.tf && l.tm){ l.f -= 4 * l.tf; l.m = l.m - 4 * l.tm + 4; if(l.m >= l.f) l.m = Math.max(l.m, 2 * l.f); } });
  // one family name, one person, unless the book has both a Herr and a Frau of that name
  const single = n => { const l = learnt.get(n); return !l || !l.tf || !l.tm; };
  const sayers = new Map(), nouns = new Set(["Herr", "Herrn", "Frau", "Fräulein", "Doktor", "Professor", "Onkel", "Tante", "Mister", "Miss", "Lord", "Lady", "Graf", "Baron"]);
  const V = "(?:" + SAYV + ")";
  const after = new RegExp("^[\\s,–-]*(?:so |da |dann )?" + V + "\\s+(?:nun |da |jetzt |dann |schließlich |endlich |leise |laut )?(?:(ich|er|sie|es|he|she|I)\\b|(Herrn?|Frau|Fräulein|Dr\\.|Doktor|Mr\\.?|Mrs\\.?|Miss|Onkel|Tante|Kommissarin|Kommissar|Professor)\\s+(\\p{Lu}[\\p{L}-]+)|(der|die|das|ein|eine|the|sein|seine|ihr|ihre|mein|meine)\\s+((?:\\p{Ll}+\\s+){0,2})(\\p{Lu}\\p{L}+|\\p{Ll}+)|(\\p{Lu}[\\p{L}-]+))", "u");
  const before = new RegExp("(?:^|[\\s,])(?:(ich|er|sie|es|he|she|I|Er|Sie|Ich|Es)|(Herrn?|Frau|Fräulein|Dr\\.|Doktor|Mr\\.?|Mrs\\.?|Miss|Onkel|Tante|Kommissarin|Kommissar|Professor)\\s+(\\p{Lu}[\\p{L}-]+)|([Dd]er|[Dd]ie|[Dd]as|[Ee]in|[Ee]ine|[Tt]he|[Ss]eine?|[Ii]hre?|[Mm]eine?)\\s+((?:\\p{Ll}+\\s+){0,2})(\\p{Lu}\\p{L}+)|(\\p{Lu}[\\p{L}-]+))\\s+(?:[\\p{Ll}]+\\s+){0,2}" + V + "(?=$|[^\\p{L}])[^.!?]{0,60}$", "u");
  const read = m => {
    if(!m) return null; const [, pr, ti, tn, ar, , no, nm] = m;
    if(pr){ const p = pr.toLowerCase(); if(p === "ich" || pr === "I") return {r: "i"}; if(p === "es") return {r: "d"}; return {r: p === "er" || p === "he" ? "m" : "f", pron: true}; }
    if(ti) return {r: /^(Frau|Fräulein|Mrs|Miss|Tante|Kommissarin)/.test(ti) ? "f" : /^(Dr|Doktor|Professor)/.test(ti) ? nameGender(tn, learnt) || "m" : "m", n: single(tn) ? tn : ti.replace(/^Herrn$/, "Herr") + " " + tn};
    if(ar){ nouns.add(no); const a = ar.toLowerCase(), f = F_NOUN.test(no), mm = M_NOUN.test(no); const g = a === "die" || a === "eine" || a === "seine" || a === "ihre" || a === "meine" ? "f" : a === "das" ? (/^(mädchen|fräulein|weib)/i.test(no) ? "f" : f ? "f" : "d") : a === "der" || a === "ein" || a === "sein" || a === "ihr" || a === "mein" ? "m" : f && !mm ? "f" : mm ? "m" : "d"; return {r: g, n: no}; }
    if(nm && !NOT_NAME.test(nm)) return {r: nameGender(nm, learnt) || "d", n: nm};
    return null;
  };
  // paragraphs as groups
  let i = 0; const hist = []; let lastQ = -99, lastF = null, lastM = null;
  while(i < segs.length){
    let j = i; while(j < segs.length && segs[j].p === segs[i].p) j++;
    let sp = null, hasQ = false, other = false;
    for(let k = i; k < j; k++){ if(segs[k].q){ hasQ = true; } else if(segs[k].text.length > 3) other = true; }
    if(hasQ){
      let first = true;
      for(let k = i; k < j; k++){
        if(!segs[k].q) continue;
        let e = k; while(e + 1 < j && segs[e + 1].q) e++;
        const nx = e + 1 < j ? segs[e + 1].text : "", pv = k > i ? segs[k - 1].text : (k > 0 && /:\s*$/.test(segs[k - 1].text) ? segs[k - 1].text : "");
        const t = read(after.exec(nx)) || (/[:,]\s*$/.test(pv) || first ? read(before.exec(pv)) : null);
        if(t){ if(t.pron && !t.n){ const l = t.r === "f" ? lastF : lastM; if(l) t.n = l; } sp = t; }
        else if(first && !other && i - lastQ <= 1 && hist.length >= 2){ const a = hist[hist.length - 1], b = hist[hist.length - 2]; if(a && b && a !== b && (a.n !== b.n || a.r !== b.r)) sp = b; }   // two people taking turns
        const cur = sp || {r: "d"};
        for(let z = k; z <= e; z++){ roles[z] = cur.r; who[z] = cur.n || null; }
        if(cur.n && cur.r !== "i"){ const o = sayers.get(cur.n) || {name: cur.n, n: 0, f: 0, m: 0}; o.n++; if(cur.r === "f") o.f++; if(cur.r === "m") o.m++; sayers.set(cur.n, o); }
        first = false; k = e;
      }
      hist.push(sp || null); if(hist.length > 4) hist.shift(); lastQ = j;
    } else if(j - i > 2) hist.length = 0;
    for(let k = i; k < j; k++) if(!segs[k].q){ const re = /(?<![\p{L}])((?:Frau|Herrn?|Fräulein)\s+)?(\p{Lu}\p{Ll}{2,14})(?![\p{L}])/gu; let m; while((m = re.exec(segs[k].text))){ if(NOT_NAME.test(m[2])) continue; const full = m[1] && !single(m[2]) ? m[1].trim().replace("Herrn", "Herr") + " " + m[2] : m[2]; if(!m[1] && !NF.includes(" " + m[2].toLowerCase() + " ") && !NM.includes(" " + m[2].toLowerCase() + " ") && !sayers.has(m[2])) continue; const g = m[1] ? (/^Frau|^Fräu/.test(m[1]) ? "f" : "m") : nameGender(m[2], learnt); if(g === "f") lastF = full; else if(g === "m") lastM = full; } }
    i = j;
  }
  // "Hans", "Castorp" and "Hans Castorp" are one person, unless several people share the family name
  const pairs = new Map();
  segs.forEach(s => { const re = /(?<!\p{L})(\p{Lu}\p{Ll}{2,16})\s+(?=(\p{Lu}\p{Ll}{2,16})(?!\p{L}))/gu; let m; while((m = re.exec(s.text))) if(!nouns.has(m[1]) && !nouns.has(m[2]) && sayers.has(m[1]) && sayers.has(m[2]) && m[1] !== m[2]){ const q = pairs.get(m[2]) || {}; q[m[1]] = (q[m[1]] || 0) + 1; pairs.set(m[2], q); } });
  const alias = new Map();
  pairs.forEach((q, last) => { const e = Object.entries(q).sort((a, b) => b[1] - a[1]), all = e.reduce((a, x) => a + x[1], 0), a = sayers.get(e[0][0]), b = sayers.get(last); if(!a || !b || e[0][1] < 2 || e[0][1] < all * 0.8 || (a.f > a.m) !== (b.f > b.m) || alias.has(e[0][0])) return; alias.set(last, e[0][0]); a.n += b.n; a.f += b.f; a.m += b.m; sayers.delete(last); });
  who.forEach((n, k) => { if(alias.has(n)) who[k] = alias.get(n); });
  // a name keeps one gender through the whole book
  const people = Array.from(sayers.values()).map(o => ({name: o.name, n: o.n, g: o.f > o.m ? "f" : o.m > o.f ? "m" : "d"})).sort((a, b) => b.n - a.n);
  const gOf = new Map(people.map(p => [p.name, p.g]));
  who.forEach((n, k) => { if(n && gOf.get(n) && gOf.get(n) !== "d" && roles[k] !== "i") roles[k] = gOf.get(n); });
  return {roles, who, people};
}

// ============================================================ speech text: what the voice should say instead of what is printed
const E1 = ["null","eins","zwei","drei","vier","fünf","sechs","sieben","acht","neun","zehn","elf","zwölf","dreizehn","vierzehn","fünfzehn","sechzehn","siebzehn","achtzehn","neunzehn"];
const E10 = ["","","zwanzig","dreißig","vierzig","fünfzig","sechzig","siebzig","achtzig","neunzig"];
function num(n, one){   // one: form of a trailing "eins" (ein, eine, einen …)
  n = Math.floor(n); if(n === 1 && one) return one; if(n < 20) return E1[n];
  if(n < 100){ const e = n % 10, z = E10[(n - e) / 10]; return e ? (e === 1 ? "ein" : E1[e]) + "und" + z : z; }
  if(n < 1000){ const h = Math.floor(n / 100), r = n % 100; return (h === 1 ? "ein" : E1[h]) + "hundert" + (r ? num(r, one) : ""); }
  if(n < 1e6){ const t = Math.floor(n / 1000), r = n % 1000; return num(t, "ein").replace(/eins$/, "ein") + "tausend" + (r ? (r < 100 ? "" : "") + num(r, one) : ""); }
  if(n < 1e9){ const m = Math.floor(n / 1e6), r = n % 1e6; return (m === 1 ? "eine Million" : num(m) + " Millionen") + (r ? " " + num(r, one) : ""); }
  if(n < 1e12){ const m = Math.floor(n / 1e9), r = n % 1e9; return (m === 1 ? "eine Milliarde" : num(m) + " Milliarden") + (r ? " " + num(r, one) : ""); }
  return String(n).split("").map(x => E1[+x]).join(" ");
}
function year(n){ if(n >= 1100 && n < 2000){ const h = Math.floor(n / 100), r = n % 100; return num(h) + "hundert" + (r ? num(r) : ""); } return num(n); }
function ordinal(n, end){ const irr = {1: "erst", 3: "dritt", 7: "siebt", 8: "acht"}, l = n % 100; let s; if(n < 20) s = irr[n] || num(n) + "t"; else if(l && l < 20) s = num(n - l) + (irr[l] || num(l) + "t"); else s = num(n) + "st"; return s + end; }
const digitsSpoken = s => s.split("").map(d => E1[+d]).join(" ");
const parseN = s => +s.replace(/[. \u00a0\u202f'’](?=\d{3})/g, "").replace(",", ".");
function amount(s, one){   // "1.234,50" → words
  s = s.trim(); const neg = /^[-−–]/.test(s); s = s.replace(/^[-−–+]/, "");
  const [i, d] = s.split(","); const whole = num(parseN(i), d ? null : one); return (neg ? "minus " : "") + whole + (d ? " Komma " + digitsSpoken(d) : "");
}
const ABBR = [
  ["z\\.\\s?B\\.", "zum Beispiel"], ["Z\\.\\s?B\\.", "Zum Beispiel"], ["d\\.\\s?h\\.", "das heißt"], ["D\\.\\s?h\\.", "Das heißt"], ["u\\.\\s?a\\.", "unter anderem"], ["o\\.\\s?ä\\.", "oder ähnliches"], ["u\\.\\s?U\\.", "unter Umständen"], ["z\\.\\s?T\\.", "zum Teil"], ["v\\.\\s?a\\.", "vor allem"], ["i\\.\\s?d\\.\\s?R\\.", "in der Regel"], ["s\\.\\s?o\\.", "siehe oben"], ["s\\.\\s?u\\.", "siehe unten"], ["v\\.\\s?Chr\\.", "vor Christus"], ["n\\.\\s?Chr\\.", "nach Christus"], ["m\\.\\s?E\\.", "meines Erachtens"], ["a\\.\\s?a\\.\\s?O\\.", "am angegebenen Ort"], ["u\\.\\s?s\\.\\s?w\\.", "und so weiter"], ["u\\.\\s?v\\.\\s?m\\.", "und vieles mehr"], ["i\\.\\s?S\\.\\s?d\\.", "im Sinne des"], ["e\\.\\s?V\\.", "eingetragener Verein"],
  ["bzw\\.", "beziehungsweise"], ["usw\\.", "und so weiter"], ["etc\\.", "et cetera"], ["ca\\.", "zirka"], ["vgl\\.", "vergleiche"], ["Vgl\\.", "Vergleiche"], ["evtl\\.", "eventuell"], ["ggf\\.", "gegebenenfalls"], ["inkl\\.", "inklusive"], ["zzgl\\.", "zuzüglich"], ["sog\\.", "sogenannte"], ["resp\\.", "respektive"], ["bes\\.", "besonders"], ["allg\\.", "allgemein"], ["Dr\\.", "Doktor"], ["Prof\\.", "Professor"], ["Dipl\\.-Ing\\.", "Diplom-Ingenieur"], ["Hr\\.", "Herr"], ["Hrn\\.", "Herrn"], ["Fr\\.(?=\\s\\p{Lu})", "Frau"], ["Frl\\.", "Fräulein"], ["St\\.(?=\\s\\p{Lu})", "Sankt"], ["Nr\\.", "Nummer"], ["Nrn\\.", "Nummern"], ["Abb\\.", "Abbildung"], ["Tab\\.(?=\\s\\d)", "Tabelle"], ["Kap\\.", "Kapitel"], ["Bd\\.", "Band"], ["Abs\\.", "Absatz"], ["Art\\.(?=\\s\\d)", "Artikel"], ["Aufl\\.", "Auflage"], ["Hrsg\\.", "Herausgeber"], ["Anm\\.", "Anmerkung"], ["Tel\\.", "Telefon"], ["Jh\\.", "Jahrhundert"], ["Jhd\\.", "Jahrhundert"], ["geb\\.", "geboren"], ["gest\\.", "gestorben"], ["Mio\\.?", "Millionen"], ["Mrd\\.?", "Milliarden"], ["Std\\.", "Stunden"], ["Min\\.", "Minuten"], ["Sek\\.", "Sekunden"], ["St(?:ck|k)\\.", "Stück"], ["Str\\.", "Straße"], ["ff\\.", "folgende"], ["Mr\\.?", "Mister"], ["Mrs\\.?", "Missis"], ["i\\.\\s?A\\.", "im Auftrag"], ["ebd\\.", "ebenda"], ["usf\\.", "und so fort"], ["jr\\.|Jr\\.", "junior"], ["sen\\.", "senior"], ["EL", "Esslöffel"], ["TL", "Teelöffel"]
].map(([a, b]) => [new RegExp("(^|[^\\p{L}\\p{N}])(?:" + a + ")(?![\\p{L}])", "gu"), "$1" + b, /\\\.$/.test(a) || /\\\.\??$/.test(a)]);
const UNITS = {"km/h": "Kilometer pro Stunde", "m/s": "Meter pro Sekunde", "km²": "Quadratkilometer", "m²": "Quadratmeter", "qm": "Quadratmeter", "cm²": "Quadratzentimeter", "m³": "Kubikmeter", "km": "Kilometer", "cm": "Zentimeter", "mm": "Millimeter", "m": "Meter", "kg": "Kilogramm", "g": "Gramm", "mg": "Milligramm", "t": "Tonnen", "l": "Liter", "ml": "Milliliter", "°C": "Grad Celsius", "°": "Grad", "%": "Prozent", "‰": "Promille", "€": "Euro", "EUR": "Euro", "$": "Dollar", "£": "Pfund", "CHF": "Franken", "kWh": "Kilowattstunden", "kW": "Kilowatt", "MW": "Megawatt", "GB": "Gigabyte", "MB": "Megabyte", "kB": "Kilobyte", "h": "Stunden", "min": "Minuten", "kcal": "Kilokalorien", "Uhr": "Uhr"};
const UK = Object.keys(UNITS).sort((a, b) => b.length - a.length).map(u => u.replace(/[.$*+?^|()[\]{}\\/]/g, "\\$&")).join("|");
const N = "\\d{1,3}(?:[. \\u00a0\\u202f]\\d{3})+(?:,\\d+)?|\\d+(?:,\\d+)?";
const MON = MONTHS.split("|").filter(m => m !== "Jänner"), RE_UNIT = new RegExp("(^|[^\\p{L}\\p{N},.])([-−]?(?:" + N + "))\\s?(" + UK + ")(?![\\p{L}\\p{N}])", "gu");
const MASC = /^(?:Kilometer|Meter|Zentimeter|Millimeter|Euro|Dollar|Franken|Liter|Milliliter|Quadratmeter|Kubikmeter|Quadratkilometer)/;
const RULER = /(\p{Lu}\p{Ll}{3,})\s([IVX]{1,5})(\.?)(?=[\s,.;:!?)]|$)/gu;
const SPELL = {USA: "U-S-A", EU: "E-U", DNA: "D-N-A", DNS: "D-N-S", ARD: "A-R-D", ZDF: "Z-D-F", DDR: "D-D-R", BRD: "B-R-D", USB: "U-S-B", PDF: "P-D-F", CDU: "C-D-U", SPD: "S-P-D", FDP: "F-D-P", CSU: "C-S-U", LKW: "L-K-W", PKW: "P-K-W", KI: "K-I", IT: "I-T", TV: "T-V", UNO: "Uno", NATO: "Nato", WLAN: "W-Lan", GmbH: "G-m-b-H", AG: "A-G", BGB: "B-G-B", FBI: "F-B-I", CIA: "C-I-A", CD: "C-D", DVD: "D-V-D", EKG: "E-K-G", HIV: "H-I-V", MRT: "M-R-T", UV: "U-V", EZB: "E-Z-B", SMS: "S-M-S", URL: "U-R-L", UKW: "U-K-W"};
function speakDe(t){
  // spaced-out and shouted words: "K A P I T E L", "DER STURM"
  t = t.replace(/(?<![\p{L}])(?:\p{Lu} ){3,}\p{Lu}(?![\p{L}])/gu, m => { const w = m.replace(/ /g, ""); return w[0] + w.slice(1).toLowerCase(); });
  const nextUpper = (s, at) => /^\s+\p{Lu}/u.test(s.slice(at));
  ABBR.forEach(([re, to, dot]) => { t = t.replace(re, (m, pre, off, all) => { const end = off + m.length; const rest = all.slice(end); return to.replace("$1", typeof pre === "string" ? pre : "") + (dot && !rest.trim() ? "." : ""); }); });
  t = t.replace(/(^|[^\d.,])1 (Million|Milliarde)n\b/g, "$1eine $2").replace(/\bund\/oder\b/g, "und oder");
  // dates
  t = t.replace(/(^|[^\d.])(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})(?![\d])/g, (m, a, d, mo, y) => +d > 31 || +mo > 12 || !+mo || !+d ? m : a + ordinal(+d, "DE") + " " + MON[+mo - 1] + " " + (y.length === 4 ? year(+y) : num(+y)));
  t = t.replace(new RegExp("(^|[^\\d.])(\\d{1,2})\\.\\s?(" + MONTHS + ")(?:\\s(\\d{4}))?", "g"), (m, a, d, mo, y) => +d > 31 || !+d ? m : a + ordinal(+d, "DE") + " " + mo + (y ? " " + year(+y) : ""));
  const fixOrd = (pre) => /(?:^|\s)(?:am|vom|zum|beim|im|dem|den|des|bis|ab|seit|zur|einem|einen|(?:in|an|auf|mit|bei|nach|von|zu|aus|seit|vor|ab|während) der)\s*$/i.test(pre) ? "en" : /(?:^|\s)(?:ein|mein|sein|ihr|kein)\s*$/i.test(pre) ? "er" : /(?:^|\s)(?:der|die|das|eine)\s*$/i.test(pre) ? "e" : "er";
  t = t.replace(/(\p{L}+)DE(?=\s)/gu, (m, w, off, all) => /(?:er|eit)?st$|t$/.test(w) ? w + fixOrd(all.slice(0, off)) : m);
  // time
  t = t.replace(/(^|[^\d:.,])([01]?\d|2[0-4])[:.]([0-5]\d)\s?(?:Uhr|h)(?![\p{L}])/gu, (m, a, h, mi) => a + num(+h, "ein") + " Uhr" + (+mi ? " " + num(+mi) : ""));
  t = t.replace(/(^|[^\d:.,])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/g, (m, a, h, mi) => a + num(+h, "ein") + " Uhr" + (+mi ? " " + num(+mi) : ""));
  // §, page numbers, ranges
  t = t.replace(/§§\s?/g, "Paragraphen ").replace(/§\s?/g, "Paragraph ");
  t = t.replace(/(^|[\s(])S\.\s?(?=\d)/g, "$1Seite ").replace(/(\d)\s?f\.(?=[\s,;)]|$)/g, "$1 folgende");
  t = t.replace(/(\d)\s?[–-]\s?(?=\d)(?!\d{1,2}-)/g, (m, d, off, all) => /\d{4,}\s?-\s?\d{3,}/.test(all.slice(Math.max(0, off - 6), off + 8)) && !/(1\d|20)\d\d\s?[–-]\s?(1\d|20)\d\d/.test(all.slice(Math.max(0, off - 4), off + 9)) ? m : d + " bis ");
  // rulers and roman numbers
  t = t.replace(/(Kapitel|Band|Teil|Buch|Akt|Szene|Aufzug|Abschnitt|Gesang|Klasse|Capitel|Theil)\s([IVXLC]{1,7})(?![\p{L}])/gu, (m, a, r) => a + " " + num(roman(r)));
  t = t.replace(RULER, (m, name, r, dot, off, all) => { if(/^(Kapitel|Band|Teil|Typ|Vitamin|Phase|Stufe|Gruppe)$/.test(name) || (r.length === 1 && r === "I" && !dot)) return m; const n = roman(r); if(n > 30) return m; const pre = all.slice(0, off), gen = /(?:des|Königs|Kaisers|Papstes)\s*$/.test(pre); const rest = all.slice(off + m.length); return name + (gen || /s$/.test(name) && /(unter|Tod|Hof|Regierung|Zeit|Herrschaft)\s*$/.test(pre) ? " des " + ordinal(n, "en") : " der " + ordinal(n, "e")) + (dot && (!rest.trim()) ? "." : ""); });
  // currency and units
  t = t.replace(/([€$£])\s?(\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)/g, "$2 $1");
  t = t.replace(/(\d{1,3}(?:\.\d{3})+),(\d{2})\s?(€|EUR|Euro)(?![\p{L}])/gu, (m, a, b) => num(parseN(a), "ein") + " Euro" + (+b ? " " + num(+b) : ""));
  t = t.replace(/(\d+),(\d{2})\s?(€|EUR|Euro)(?![\p{L}])/gu, (m, a, b) => num(+a, "ein") + " Euro" + (+b ? " " + num(+b) : ""));
  t = t.replace(RE_UNIT, (m, a, n, u) => { let U = UNITS[u]; if(u === "Uhr" && /,/.test(n)) return m; const one = MASC.test(U) || u === "%" || u === "kg" || u === "g" || u === "°" || u === "°C" || u === "Uhr" ? "ein" : "eine"; if(parseN(n) === 1 && !/,/.test(n)) U = U.replace(/(Stunde|Minute|Tonne)n$/, "$1"); return a + amount(n, one) + " " + U; });
  // ordinals: "im 19. Jahrhundert", "der 3. Mann"
  t = t.replace(/(^|[^\d.,])(\d{1,3})\.(?=\s\p{L})/gu, (m, a, n, off, all) => { const rest = all.slice(off + m.length), pre = all.slice(0, off) + a; if(/^\s\p{Ll}/u.test(rest) || /(?:^|\s)(?:am|im|vom|zum|zur|dem|den|des|der|die|das|beim|ein|eine|einen|einem|seit|ins|jede[rnms]?|sein|ihr|mein)\s*$/i.test(pre)) return a + ordinal(+n, fixOrd(pre)); return m; });
  // phone-like and long digit strings digit by digit
  t = t.replace(/(?<![\d.,])0\d{3,}(?![\d.,]\d)/g, m => digitsSpoken(m));
  // years
  t = t.replace(/(^|[^\d.,])(1[1-9]\d\d|20\d\d)(er|ern)?(?![\d]|[.,]\d)/g, (m, a, y, er) => a + year(+y) + (er || ""));
  // fractions and the rest
  const FR = {"½": "ein halb", "¼": "ein Viertel", "¾": "drei Viertel", "⅓": "ein Drittel", "⅔": "zwei Drittel"};
  t = t.replace(/(\d+)\s?([½¼¾⅓⅔])/g, (m, a, b) => num(+a, "ein") + "ein" === "einein" && b === "½" ? "eineinhalb" : b === "½" ? num(+a) + "einhalb" : num(+a) + " und " + FR[b]).replace(/[½¼¾⅓⅔]/g, m => m === "½" ? "einen halben" : FR[m]);
  t = t.replace(/(^|[^\d.,])(\d{1,2})er(?![\p{L}])/gu, (m, a, n) => a + num(+n) + "er");
  t = t.replace(/(^|[^\d])(\d{1,2})\.(\d{1,2})(?:\.(\d{1,2}))?(?=[\s,;:)]|$)/g, (m, a, x, y, z) => a + num(+x) + " Punkt " + num(+y) + (z ? " Punkt " + num(+z) : ""));
  t = t.replace(/(?<![\d.,])\d{7,}(?![\d.,]\d)/g, m => digitsSpoken(m));
  t = t.replace(new RegExp("(^|[^\\d.,\\p{L}])([-−]?(?:" + N + "))(?![\\d])", "gu"), (m, a, n, off, all) => { const nx = all.slice(off + m.length); let one = null; if(parseN(n.replace(/^[-−]/, "")) === 1 && /^\s\p{L}/u.test(nx)) one = /^\s(?:Jahr|Kind|Mal|Buch|Tag|Monat|Mann|Haus|Kilo|Pfund|Glas|Ei|Stück)\b/.test(nx) ? "ein" : /^\s(?:Woche|Stunde|Minute|Sekunde|Person|Frau|Million|Milliarde|Seite|Tasse|Prise)\b/.test(nx) ? "eine" : null; return a + amount(n, one); });
  t = t.replace(/\d+/g, m => m.length > 6 ? digitsSpoken(m) : num(+m));
  // signs
  t = t.replace(/\s&\s/g, " und ").replace(/\s\+\s/g, " plus ").replace(/\s=\s/g, " gleich ").replace(/(\p{L}{3,})\/(-?innen|in)\b/gu, "$1 und $1$2").replace(/\s?\/\s?(?=\p{L})/gu, " oder ").replace(/(\p{Ll})[*:_](innen|in)(?![\p{L}])/gu, "$1$2");
  Object.keys(SPELL).forEach(k => { if(t.includes(k)) t = t.replace(new RegExp("(?<![\\p{L}])" + k + "(?![\\p{L}])", "gu"), SPELL[k]); });
  t = t.replace(/(?<![\p{L}-])\p{Lu}{2,}(?:\s\p{Lu}{2,})+(?![\p{L}-])/gu, m => m.replace(/(\p{Lu})(\p{Lu}+)/gu, (x, a, b) => a + b.toLowerCase()));
  t = t.replace(/(?<![\p{L}-])(\p{Lu})([\p{Lu}ß]{4,})(?![\p{L}-])/gu, (m, a, b) => a + b.toLowerCase());
  return t;
}
function speakText(text, lang, dict){
  let t = " " + String(text || "") + " ";
  (dict || []).forEach(([a, b]) => { if(a) t = t.replace(new RegExp("(?<![\\p{L}\\p{N}])" + a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\p{N}])", "gu"), () => b); });
  t = t.replace(/https?:\/\/(?:www\.)?([^\s/)]+)[^\s)]*/g, "$1").replace(/\[(?:\d{1,3}(?:[,–-]\s?\d{1,3})*|\*)\]/g, "").replace(/(\p{L})[¹²³⁴⁵⁶⁷⁸⁹⁰]+/gu, "$1");
  t = t.replace(/_([^_]+)_/g, "$1").replace(/\*{1,2}([^*]+)\*{1,2}/g, "$1").replace(/[•▪●◦■□►▶→]/g, " ").replace(/…|\.\s?\.\s?\./g, "…");
  if(lang === "de") t = speakDe(t);
  // quotes say nothing; dashes become a small breath
  t = t.replace(/[„“”»«"‚‘›‹]/g, "").replace(/\s[–—-]{1,2}\s?(?=\S)/g, ", ").replace(/[–—]/g, ", ").replace(/\s*\(\s*/g, ", ").replace(/\s*\)\s*(?=[.,;:!?])/g, "").replace(/\s*\)\s*/g, ", ").replace(/,(\s*,)+/g, ",").replace(/([.!?…:;])\s*,/g, "$1").replace(/,\s*([.!?…:;])/g, "$1").replace(/^\s*[,;:]\s*/, "");
  return t.replace(/\s+([,.;:!?…])/g, "$1").replace(/\s+/g, " ").trim();
}

// ============================================================ pages (PDF or photo) → clean reading text
/* pages: [{w, h, lines: [{x, y, w, size, text, bold}]}], y grows downwards, lines in reading order */
function pagesToText(pages, opts){
  opts = opts || {};
  const sizes = new Map(); pages.forEach(p => p.lines.forEach(l => { const k = Math.round(l.size * 2) / 2; sizes.set(k, (sizes.get(k) || 0) + l.text.length); }));
  let body = 10, bn = 0; sizes.forEach((n, k) => { if(n > bn){ bn = n; body = k; } });
  const norm = t => t.toLowerCase().replace(/\d+/g, "#").replace(/\b[ivxlc]{1,7}\b/g, "#").replace(/[^\p{L}#]+/gu, " ").trim();
  const PAGE_NO = /^[\s\-–—|•·[(]*(?:(?:Seite|Page|S\.)\s*)?(?:\d{1,4}|[ivxlc]{1,7}|[IVXLC]{1,7})(?:\s*(?:von|of|\/)\s*\d{1,4})?[\s\-–—|•·\])]*$/;
  // running heads and feet: lines at the edge that come back on other pages
  const edge = (p, pi) => { const ls = p.lines.slice().sort((a, b) => a.y - b.y), top = [], bot = [], n = ls.length; ls.forEach((l, i) => { if(i < 3 && l.y < p.h * 0.16) top.push(l); if(i >= n - 3 && l.y > p.h * 0.84) bot.push(l); }); return {top, bot}; };
  const E = pages.map(edge), seen = new Map(), prefix = new Map();
  E.forEach((e, i) => ["top", "bot"].forEach(k => e[k].forEach(l => { const t = k + norm(l.text); if(t.length > 3){ const a = seen.get(t) || new Set(); a.add(i); seen.set(t, a); } })));
  const dropped = {pageNo: 0, running: 0, notes: 0, toc: 0};
  const many = Math.max(3, Math.min(6, Math.ceil(pages.length * 0.12)));
  const out = []; let fontHead = 0;
  pages.forEach((p, pi) => {
    const drop = new Set(), e = E[pi], ls = p.lines.slice().sort((a, b) => a.y - b.y);
    const repeats = (k, l) => { const s = seen.get(k + norm(l.text)); return s && (s.size >= many || (pages.length >= 2 && pages.length < 6 && s.size >= Math.max(2, pages.length - 1))); };
    const gapAfter = l => { const nx = ls.find(x => x.y > l.y + l.size * 0.5); return nx ? nx.y - l.y : 99; };
    e.top.forEach(l => { if(PAGE_NO.test(l.text) && (l.size <= body * 1.25 || pages.length > 20) && !(l.size > body * 1.15 && /^\s*\d{1,2}\s*$/.test(l.text))){ drop.add(l); dropped.pageNo++; } else if(repeats("top", l)){ drop.add(l); dropped.running++; } });
    e.bot.forEach(l => { if(PAGE_NO.test(l.text)){ drop.add(l); dropped.pageNo++; } else if(repeats("bot", l)){ drop.add(l); dropped.running++; } });
    // "12   Der Zauberberg" or "Der Zauberberg   13": a page number on the same line as a running head
    [["top", e.top[0]], ["bot", e.bot[e.bot.length - 1]]].forEach(([k, l]) => { if(l && !drop.has(l) && pages.length > 3 && /^(?:\d{1,4}\s+\S.{2,70}|.{3,70}\s\d{1,4})$/.test(l.text) && !/[.!?,;]$/.test(l.text) && l.size <= body * 1.05 && (k === "top" ? gapAfter(l) > l.size * 1.9 : true)){ const s = l.text.replace(/^\d{1,4}\s+|\s\d{1,4}$/g, ""); const no = +(l.text.match(/^\d{1,4}|\d{1,4}$/) || [0])[0]; if(Math.abs(no - pi) < 60 && s.length < 75){ drop.add(l); dropped.running++; } } });
    // footnotes: small print at the foot of the page that starts with a mark
    const rest = ls.filter(l => !drop.has(l)); let cut = -1;
    for(let i = rest.length - 1; i >= 0 && rest[i].y > p.h * 0.4; i--){ const l = rest[i]; if(l.size > body * 0.93) break; if(/^\s*(?:\d{1,3}|[*†‡]{1,3}|[a-z]\))[\s.)]*\s*\S/.test(l.text) && !/^\s*\d+\s*$/.test(l.text)) cut = i; }
    if(cut > 0) rest.slice(cut).forEach(l => { drop.add(l); dropped.notes++; });
    // table of contents lines: "Kapitel 3 ........ 45"
    const toc = p.lines.filter(l => /(?:\.\s?){4,}\s*\d{1,4}\s*$|\s_{4,}\s*\d+$/.test(l.text));
    if(toc.length >= 3) p.lines.forEach(l => { if(toc.includes(l) || (toc.length > p.lines.length * 0.4)){ drop.add(l); dropped.toc++; } });
    const keep = p.lines.filter(l => !drop.has(l) && l.text.trim());
    if(!keep.length) return;
    // page geometry for paragraph breaks
    const bodyL = keep.filter(l => Math.abs(l.size - body) < body * 0.12), xs = bodyL.map(l => Math.round(l.x)).sort((a, b) => a - b);
    const left = xs.length ? xs[Math.floor(xs.length * 0.25)] : 0, right = Math.max(0, ...bodyL.map(l => l.x + l.w));
    const gaps = []; for(let i = 1; i < keep.length; i++){ const g = keep[i].y - keep[i - 1].y; if(g > 0 && g < body * 4) gaps.push(g); } gaps.sort((a, b) => a - b);
    const lead = gaps.length ? gaps[Math.floor(gaps.length * 0.4)] : body * 1.3;
    keep.forEach((l, i) => {
      const pr = keep[i - 1], t = l.text.replace(/\s+/g, " ").replace(/\u00ad(?=.)/g, "").replace(/\u00ad$/, "-").trim(); let brk = false;
      const big = l.size > body * 1.14, pbig = pr && pr.size > body * 1.14;
      if(!pr) brk = null;
      else if(big !== pbig) brk = true;
      else if(big) brk = l.y - pr.y > l.size * 2.1;
      else if(l.y < pr.y - body) brk = null;                                       // next column
      else if(l.y - pr.y > lead * 1.45) brk = true;
      else if(l.x > pr.x + body * 0.8 && l.x > left + body * 0.8 && l.x < left + body * 5 && /[.!?:…“”«»"]\s*$/.test(pr.text)) brk = true;      // indented first line
      else if(pr.x + pr.w < right - (right - left) * 0.18 && /[.!?:…“”«»"]\s*$/.test(pr.text) && /^[„»«“"(\d\p{Lu}–•-]/u.test(t)) brk = true;      // short last line
      else if(/^\s*(?:[•▪●◦–-]|\d{1,2}[.)])\s+\S/.test(t) && /[.!?:;,…]\s*$|^.{0,60}$/.test(pr.text)) brk = true;
      else if(l.bold && !pr.bold && t.length < 80 && /[.!?:…“”«»"]\s*$/.test(pr.text)) brk = true;
      else if(pr.bold && !l.bold && pr.text.length < 80 && !/[,;-]$/.test(pr.text)) brk = true;
      const head = (big && t.length < 120) || (l.bold && brk !== false && t.length < 70 && !/[.!?,;:]$/.test(t) && keep[i + 1] && !keep[i + 1].bold);
      if(big) fontHead++;
      out.push({t, brk, head, big, page: pi});
    });
  });
  // glue lines into paragraphs; brk null = decide by the words
  let text = ""; const heads = [], pageStart = []; let prevHead = false;
  out.forEach((l, i) => {
    if(pageStart[l.page] === undefined) pageStart[l.page] = text.length;
    if(!text){ if(l.head) heads.push({o: 0, t: l.t, big: l.big}); text = l.t; prevHead = l.head; return; }
    let brk = l.brk; if(brk === null) brk = l.head || prevHead || /[.!?…:]["“”»«)]?\s*$/.test(text) && !/^\p{Ll}/u.test(l.t);
    if(brk){ text = text + "\n\n"; if(l.head) heads.push({o: text.length, t: l.t, big: l.big}); text += l.t; }
    else if(/\p{L}[-­¬]$/u.test(text) && /^\p{Ll}/u.test(l.t) && !/^(?:und|oder|bzw|noch)\b/.test(l.t)) text = text.slice(0, -1) + l.t;
    else if(/\p{L}-$/u.test(text) && /^\p{Lu}/u.test(l.t)) text += l.t;
    else { text += " " + l.t; if(l.head && prevHead && heads.length) heads[heads.length - 1].t += " " + l.t; }
    prevHead = l.head;
  });
  let chapters = heads.filter(h => h.big && /[\p{L}\d]/u.test(h.t) && h.t.length < 110).map(h => ({o: h.o, t: h.t}));
  const auto = findChapters(text);
  if(auto.length >= Math.max(2, chapters.length * 0.6) || !chapters.length) chapters = auto.length ? auto : chapters;
  if(chapters.length > 3 && text.length / chapters.length < 350) chapters = auto;
  return {text, chapters, dropped, body, pageStart};
}
// pdf.js text items → lines
function pdfLines(items, pageW, pageH, view){
  const x0 = view ? view[0] : 0, y0 = view ? view[1] : 0, lines = []; let cur = null;
  items.forEach(it => {
    if(!it.str && !it.hasEOL) return;
    const tr = it.transform, size = Math.hypot(tr[2], tr[3]) || it.height || 1, x = tr[4] - x0, y = pageH - (tr[5] - y0);
    if(Math.abs(tr[1]) > Math.abs(tr[0]) * 0.5 && it.str.trim()) return;                                   // text turned on its side (margins, watermarks)
    if(cur && it.str){
      const same = Math.abs(y - cur.y) < Math.max(cur.size, size) * 0.55 && x > cur.x + cur.w - cur.size * 3 - 2 && x - (cur.x + cur.w) < Math.max(40, cur.size * 6);
      if(same && size < cur.size * 0.78 && y < cur.y - cur.size * 0.12 && /^\s*[\d*†]{1,3}\s*$/.test(it.str)) return;            // superscript footnote mark
      if(!same){ lines.push(cur); cur = null; }
    }
    if(!it.str) return;
    if(!cur){ if(!it.str.trim()) return; cur = {x, y, w: it.width, size, text: it.str, bold: /bold|black|heavy|semibold|demi/i.test(it.fontName || ""), n: it.str.length}; return; }
    const gap = x - (cur.x + cur.w);
    if(gap > cur.size * 0.18 && !/\s$/.test(cur.text) && !/^\s/.test(it.str)) cur.text += " ";
    if(it.str.trim() && size > cur.size * 1.3 && cur.n <= 2){ cur.size = size; cur.y = Math.max(cur.y, y); }   // drop cap next to text keeps the text size
    if(size < cur.size * 0.75 && cur.n <= 2 && it.str.trim().length > 3){ cur.size = size; }
    cur.text += it.str; cur.n += it.str.length; cur.w = Math.max(cur.w, x + it.width - cur.x);
  });
  if(cur) lines.push(cur);
  return lines.filter(l => l.text.trim());
}
// recognised photo lines [{x,y,w,h,text}] → reading order with columns
function ocrLines(ls, W){
  const L = ls.map(l => ({x: l.x, y: l.y + l.h, w: l.w, size: l.h, text: l.text, top: l.y})).filter(l => l.text.trim());
  if(!L.length) return L;
  // typical misreadings in German print: "ú" for "ü", a gap before the closing mark
  const german = /[äöüß]/.test(L.map(l => l.text).join(" "));
  L.forEach(l => { if(german) l.text = l.text.replace(/[úù]/g, "ü").replace(/Ú/g, "Ü"); l.text = l.text.replace(/([\p{L}][,.!?]) ([«“])(?=\s|$)/gu, "$1$2"); });
  const med = L.map(l => l.size).sort((a, b) => a - b)[Math.floor(L.length / 2)];
  // the height of a recognised line depends on its letters (g, h, A): treat similar sizes as equal
  L.forEach(l => { if(l.size > med * 0.72 && l.size < med * 1.38) l.size = med; });
  const mid = [], minX = Math.min(...L.map(l => l.x)), maxX = Math.max(...L.map(l => l.x + l.w)), span = maxX - minX;
  for(let f = 0.35; f <= 0.65; f += 0.02){ const x = minX + span * f; mid.push([x, L.filter(l => l.x < x - med * 0.3 && l.x + l.w > x + med * 0.3).length]); }
  const bestN = Math.min(...mid.map(m => m[1])), c = mid.filter(m => m[1] === bestN), cx = c[Math.floor(c.length / 2)][0];
  const a = L.filter(l => l.x + l.w / 2 < cx), b = L.filter(l => l.x + l.w / 2 >= cx);
  const yr = g => [Math.min(...g.map(l => l.y)), Math.max(...g.map(l => l.y))];
  let cols = false; if(bestN <= L.length * 0.08 && a.length > 5 && b.length > 5){ const [p, q] = yr(a), [r, s] = yr(b); cols = Math.min(q, s) - Math.max(p, r) > (Math.max(q, s) - Math.min(p, r)) * 0.45 && b.filter(l => Math.abs(l.x - b.map(z => z.x).sort((u, v) => u - v)[b.length >> 1]) < med * 2).length > b.length * 0.5; }
  const rows = g => {   // pieces on the same height form one line
    const o = []; g.slice().sort((u, v) => u.y - v.y).forEach(l => { const p = o[o.length - 1]; if(p && Math.abs(l.y - p.y) < med * 0.5){ p.parts.push(l); } else o.push({y: l.y, parts: [l]}); });
    return o.map(r => { const ps = r.parts.sort((u, v) => u.x - v.x), e = ps[ps.length - 1]; return {x: ps[0].x, y: r.y, w: e.x + e.w - ps[0].x, size: Math.max(...ps.map(z => z.size)), text: ps.map(z => z.text).join(" ")}; });
  };
  if(!cols) return rows(L);
  const wide = L.filter(l => l.x < cx - med && l.x + l.w > cx + med), topW = wide.filter(l => l.y < L.length && l.y <= Math.min(yr(a)[0], yr(b)[0]) + med);
  return rows(topW).concat(rows(a.filter(l => !topW.includes(l))), rows(b.filter(l => !topW.includes(l))));
}

return {detectLang, sentences, quoteSpans, quoteDir, paragraphs, findChapters, headingKind, segment, analyse, measure, classify, KINDS, passageMoods, castRoles, nameGender, speakText, num, ordinal, year, pagesToText, pdfLines, ocrLines, words};
});
