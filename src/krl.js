// ===================== krl.js : KRL lexer, parser, interpreter =====================
class KrlError extends Error {
  constructor(msg, line, file) { super(msg); this.line = line; this.file = file; this.krl = true; }
}
const ABORT = { abort: true };

const STRUCTS = {
  FRAME: ['X', 'Y', 'Z', 'A', 'B', 'C'],
  POS: ['X', 'Y', 'Z', 'A', 'B', 'C', 'S', 'T'],
  E6POS: ['X', 'Y', 'Z', 'A', 'B', 'C', 'S', 'T', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6'],
  AXIS: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'],
  E6AXIS: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6'],
  VEL_STRUC: ['CP', 'ORI1', 'ORI2'],
  ACC_STRUC: ['CP', 'ORI1', 'ORI2'],
  APO_STRUC: ['CVEL', 'CPTP', 'CDIS', 'CORI'],
};
const BASIC_TYPES = ['INT', 'REAL', 'BOOL', 'CHAR'];
const ALL_TYPES = BASIC_TYPES.concat(Object.keys(STRUCTS).filter(k => !k.endsWith('_STRUC')));
const KEYWORDS = new Set(('DEF DEFFCT END ENDFCT DEFDAT ENDDAT IF THEN ELSE ENDIF WHILE ENDWHILE REPEAT UNTIL FOR TO STEP ENDFOR ' +
  'LOOP ENDLOOP EXIT SWITCH CASE DEFAULT ENDSWITCH WAIT SEC HALT RETURN DECL GLOBAL CONST PTP LIN CIRC PTP_REL LIN_REL ' +
  'SPTP SLIN SCIRC SPTP_REL SLIN_REL AND OR NOT EXOR TRUE FALSE SIGNAL CONTINUE PUBLIC C_PTP C_DIS C_VEL C_ORI C_SPL CA GOTO INTERRUPT TRIGGER').split(' '));
const MOTION_KW = { PTP: 'PTP', SPTP: 'PTP', LIN: 'LIN', SLIN: 'LIN', CIRC: 'CIRC', SCIRC: 'CIRC', PTP_REL: 'PTP_REL', SPTP_REL: 'PTP_REL', LIN_REL: 'LIN_REL', SLIN_REL: 'LIN_REL' };
const BLOCK_ENDS = new Set(['END', 'ENDFCT', 'ENDIF', 'ELSE', 'ENDWHILE', 'UNTIL', 'ENDFOR', 'ENDLOOP', 'ENDSWITCH', 'CASE', 'DEFAULT', 'ENDDAT']);
const APPROX = new Set(['C_PTP', 'C_DIS', 'C_VEL', 'C_ORI', 'C_SPL']);

// ---------------- Lexer ----------------
function krlLex(src, file) {
  const toks = []; const lines = src.replace(/\r/g, '').split('\n');
  for (let ln = 0; ln < lines.length; ln++) {
    const s = lines[ln]; const line = ln + 1; let i = 0;
    if (/^\s*&/.test(s)) { toks.push({ k: 'nl', line }); continue; }
    while (i < s.length) {
      const ch = s[i];
      if (ch === ' ' || ch === '\t') { i++; continue; }
      if (ch === ';') break;
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] || '') && !(toks.length && toks[toks.length - 1].k === 'id'))) {
        const m = /^(\d*\.?\d*)([eE][+-]?\d+)?/.exec(s.slice(i));
        const t = m[0]; i += t.length;
        toks.push({ k: 'num', v: parseFloat(t), isInt: !/[.eE]/.test(t), line, col: i }); continue;
      }
      if (/[A-Za-z_$]/.test(ch)) {
        const m = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(s.slice(i)); i += m[0].length;
        toks.push({ k: 'id', v: m[0].toUpperCase(), raw: m[0], line, col: i }); continue;
      }
      if (ch === '#') {
        const m = /^#([A-Za-z_][A-Za-z0-9_]*)/.exec(s.slice(i));
        if (!m) throw new KrlError("Unexpected character '#'", line, file);
        i += m[0].length; toks.push({ k: 'enum', v: m[1].toUpperCase(), line, col: i }); continue;
      }
      if (ch === '"') {
        const j = s.indexOf('"', i + 1); if (j < 0) throw new KrlError('Unterminated string', line, file);
        toks.push({ k: 'str', v: s.slice(i + 1, j), line, col: i }); i = j + 1; continue;
      }
      const two = s.substr(i, 2);
      if (['==', '<>', '<=', '>='].includes(two)) { toks.push({ k: 'op', v: two, line, col: i }); i += 2; continue; }
      if ('=<>+-*/:,()[]{}.'.includes(ch)) { toks.push({ k: 'op', v: ch, line, col: i }); i++; continue; }
      throw new KrlError(`Unexpected character '${ch}'`, line, file);
    }
    toks.push({ k: 'nl', line });
  }
  toks.push({ k: 'eof', line: lines.length });
  return toks;
}

// ---------------- Parser ----------------
class KrlParser {
  constructor(src, file) { this.file = file; this.t = krlLex(src, file); this.i = 0; }
  peek(o = 0) { return this.t[this.i + o]; }
  next() { return this.t[this.i++]; }
  err(msg, tok) { throw new KrlError(msg, (tok || this.peek()).line, this.file); }
  isOp(v, o = 0) { const t = this.peek(o); return t.k === 'op' && t.v === v; }
  isKw(v, o = 0) { const t = this.peek(o); return t.k === 'id' && t.v === v; }
  eatOp(v) { if (this.isOp(v)) { this.i++; return true; } return false; }
  eatKw(v) { if (this.isKw(v)) { this.i++; return true; } return false; }
  expectOp(v) { if (!this.eatOp(v)) this.err(`'${v}' expected`); }
  expectKw(v) { if (!this.eatKw(v)) this.err(`${v} expected`); }
  ident() { const t = this.peek(); if (t.k !== 'id') this.err('Name expected'); this.i++; return t.v; }
  skipNl() { while (this.peek().k === 'nl') this.i++; }
  eol() { const t = this.peek(); if (t.k === 'nl') { this.i++; return; } if (t.k === 'eof') return; this.err(`Unexpected '${t.raw || t.v}' – end of line expected`); }

  parseSrc() {
    const routines = [];
    for (; ;) {
      this.skipNl(); const t = this.peek();
      if (t.k === 'eof') break;
      this.eatKw('GLOBAL');
      if (this.isKw('DEF')) routines.push(this.parseDef(false));
      else if (this.isKw('DEFFCT')) routines.push(this.parseDef(true));
      else this.err('DEF expected – statements must be inside DEF … END');
    }
    if (!routines.length) this.err('No DEF found in .src file');
    return routines;
  }
  parseDef(isFct) {
    const startTok = this.next(); let rtype = null;
    if (isFct) rtype = this.ident();
    const name = this.ident(); const params = [];
    this.expectOp('(');
    if (!this.isOp(')')) {
      do {
        const pn = this.ident(); let mode = 'IN';
        if (this.eatOp(':')) { mode = this.ident(); if (mode !== 'IN' && mode !== 'OUT') this.err('IN or OUT expected'); }
        params.push({ name: pn, mode });
      } while (this.eatOp(','));
    }
    this.expectOp(')'); this.eol();
    const { body, term } = this.parseBlock([isFct ? 'ENDFCT' : 'END']);
    this.eol();
    return { name, params, body, isFct, rtype, line: startTok.line, endLine: term.line, file: this.file };
  }
  parseDat() {
    this.skipNl();
    let name = 'DAT';
    const hasHeader = this.eatKw('DEFDAT');
    if (hasHeader) { name = this.ident(); this.eatKw('PUBLIC'); this.eol(); }
    const stmts = [];
    for (; ;) {
      this.skipNl(); const t = this.peek();
      if (t.k === 'eof') { if (hasHeader) this.err('ENDDAT expected'); break; }
      if (this.eatKw('ENDDAT')) { this.eol(); break; }
      const s = this.parseStatement(); if (s) {
        if (!['decl', 'assign', 'signal'].includes(s.t)) this.err('Only declarations are allowed in a .dat file', t);
        stmts.push(s);
      }
    }
    return { name, stmts };
  }
  parseBlock(terms) {
    const body = [];
    for (; ;) {
      this.skipNl(); const t = this.peek();
      if (t.k === 'eof') this.err(`${terms.join(' or ')} expected before end of file`);
      if (t.k === 'id' && terms.includes(t.v)) { this.i++; return { body, term: t }; }
      if (t.k === 'id' && BLOCK_ENDS.has(t.v)) this.err(`${terms.join(' or ')} expected, found ${t.raw}`);
      const s = this.parseStatement(); if (s) body.push(s);
    }
  }
  parseStatement() {
    const t = this.peek(); const line = t.line; const f = this.file;
    if (t.k !== 'id') this.err(`Unexpected '${t.v}'`);
    const kw = t.v;
    // label  name:
    if (this.isOp(':', 1) && this.peek(2).k === 'nl') { this.i += 2; return null; }
    if (kw === 'GLOBAL' || kw === 'DECL' || kw === 'CONST' ||
      (ALL_TYPES.includes(kw) && this.peek(1).k === 'id')) return this.parseDecl();
    if (kw === 'SIGNAL') {
      this.i++; const name = this.ident(); const target = this.parseExpr();
      if (this.eatKw('TO')) this.parseExpr();
      this.eol(); return { t: 'signal', name, target, line, file: f };
    }
    if (kw === 'IF') {
      this.i++; const cond = this.parseExpr(); this.expectKw('THEN'); this.eol();
      const a = this.parseBlock(['ELSE', 'ENDIF']); let els = [];
      if (a.term.v === 'ELSE') { this.eol(); els = this.parseBlock(['ENDIF']).body; }
      this.eol(); return { t: 'if', cond, then: a.body, else: els, line, file: f };
    }
    if (kw === 'WHILE') {
      this.i++; const cond = this.parseExpr(); this.eol();
      const b = this.parseBlock(['ENDWHILE']); this.eol(); return { t: 'while', cond, body: b.body, line, file: f };
    }
    if (kw === 'REPEAT') {
      this.i++; this.eol(); const b = this.parseBlock(['UNTIL']); const ul = b.term.line;
      const cond = this.parseExpr(); this.eol(); return { t: 'repeat', cond, body: b.body, line, untilLine: ul, file: f };
    }
    if (kw === 'FOR') {
      this.i++; const v = this.ident(); this.expectOp('='); const from = this.parseExpr(); this.expectKw('TO');
      const to = this.parseExpr(); let step = null; if (this.eatKw('STEP')) step = this.parseExpr(); this.eol();
      const b = this.parseBlock(['ENDFOR']); this.eol(); return { t: 'for', v, from, to, step, body: b.body, line, file: f };
    }
    if (kw === 'LOOP') { this.i++; this.eol(); const b = this.parseBlock(['ENDLOOP']); this.eol(); return { t: 'loop', body: b.body, line, file: f }; }
    if (kw === 'SWITCH') {
      this.i++; const e = this.parseExpr(); this.eol(); const cases = []; let def = null;
      for (; ;) {
        this.skipNl();
        if (this.eatKw('CASE')) {
          const vals = []; do vals.push(this.parseExpr()); while (this.eatOp(',')); this.eol();
          const body = []; for (; ;) { this.skipNl(); if (this.isKw('CASE') || this.isKw('DEFAULT') || this.isKw('ENDSWITCH')) break; const s = this.parseStatement(); if (s) body.push(s); }
          cases.push({ vals, body });
        } else if (this.eatKw('DEFAULT')) {
          this.eol(); def = []; for (; ;) { this.skipNl(); if (this.isKw('CASE') || this.isKw('ENDSWITCH')) break; const s = this.parseStatement(); if (s) def.push(s); }
        } else if (this.eatKw('ENDSWITCH')) { this.eol(); break; }
        else this.err('CASE, DEFAULT or ENDSWITCH expected');
      }
      return { t: 'switch', e, cases, def, line, file: f };
    }
    if (kw === 'WAIT') {
      this.i++;
      if (this.eatKw('FOR')) { const cond = this.parseExpr(); this.eol(); return { t: 'waitfor', cond, line, file: f }; }
      if (this.eatKw('SEC')) { const e = this.parseExpr(); this.eol(); return { t: 'waitsec', e, line, file: f }; }
      this.err('WAIT FOR or WAIT SEC expected');
    }
    if (kw === 'HALT') { this.i++; this.eol(); return { t: 'halt', line, file: f }; }
    if (kw === 'EXIT') { this.i++; this.eol(); return { t: 'exit', line, file: f }; }
    if (kw === 'CONTINUE') { this.i++; this.eol(); return null; }
    if (kw === 'RETURN') {
      this.i++; let e = null; if (this.peek().k !== 'nl' && this.peek().k !== 'eof') e = this.parseExpr(); this.eol();
      return { t: 'return', e, line, file: f };
    }
    if (kw === 'GOTO' || kw === 'INTERRUPT' || kw === 'TRIGGER') this.err(`${kw} is not supported in this simulator`);
    if (MOTION_KW[kw]) {
      this.i++; const kind = MOTION_KW[kw]; const node = { t: 'motion', kind, kw, line, file: f };
      node.target = this.parseExpr();
      if (kind === 'CIRC') { this.expectOp(','); node.aux = node.target; node.target = this.parseExpr(); if (this.eatOp(',')) { this.expectKw('CA'); node.ca = this.parseExpr(); } }
      while (this.peek().k === 'id' && APPROX.has(this.peek().v)) { node.approx = this.next().v; }
      if (this.peek().k === 'enum') { const e = this.next().v; if (e !== 'BASE' && e !== 'TOOL') this.err('#BASE or #TOOL expected'); node.rel = e; }
      this.eol(); return node;
    }
    if (KEYWORDS.has(kw) && !['TRUE', 'FALSE', 'NOT'].includes(kw)) this.err(`Unexpected keyword ${kw}`);
    // assignment or call
    const lhs = this.parsePostfix();
    if (this.eatOp('=')) {
      if (lhs.t !== 'var' && lhs.t !== 'index' && lhs.t !== 'member') this.err('Invalid assignment target', t);
      const value = this.parseExpr(); this.eol(); return { t: 'assign', target: lhs, value, line, file: f };
    }
    if (lhs.t === 'call') { this.eol(); return { t: 'callst', call: lhs, line, file: f }; }
    this.err(`'=' or '(' expected after ${t.raw}`);
  }
  parseDecl() {
    const line = this.peek().line; this.eatKw('GLOBAL'); let isConst = false;
    if (this.eatKw('CONST')) isConst = true;
    this.eatKw('DECL'); this.eatKw('GLOBAL'); if (this.eatKw('CONST')) isConst = true;
    const type = this.ident();
    if (!ALL_TYPES.includes(type)) this.err(`Unknown data type ${type}`);
    const items = [];
    do {
      const name = this.ident(); if (KEYWORDS.has(name)) this.err(`${name} is a keyword`);
      let dims = null, init = null;
      if (this.eatOp('[')) { dims = []; do { const n = this.next(); if (n.k !== 'num' || !n.isInt) this.err('Array size must be an integer constant'); dims.push(n.v); } while (this.eatOp(',')); this.expectOp(']'); }
      if (this.eatOp('=')) init = this.parseExpr();
      items.push({ name, dims, init });
    } while (this.eatOp(','));
    this.eol();
    return { t: 'decl', type, items, isConst, line, file: this.file };
  }
  // expression precedence: OR/EXOR < AND < NOT < compare < + - < * / < unary - < : < postfix
  parseExpr() { return this.parseOr(); }
  parseOr() { let l = this.parseAnd(); for (; ;) { if (this.eatKw('OR')) l = { t: 'bin', op: 'OR', l, r: this.parseAnd() }; else if (this.eatKw('EXOR')) l = { t: 'bin', op: 'EXOR', l, r: this.parseAnd() }; else return l; } }
  parseAnd() { let l = this.parseNot(); while (this.eatKw('AND')) l = { t: 'bin', op: 'AND', l, r: this.parseNot() }; return l; }
  parseNot() { if (this.eatKw('NOT')) return { t: 'un', op: 'NOT', e: this.parseNot() }; return this.parseCmp(); }
  parseCmp() {
    let l = this.parseAdd();
    for (; ;) { const t = this.peek(); if (t.k === 'op' && ['==', '<>', '<', '>', '<=', '>='].includes(t.v)) { this.i++; l = { t: 'bin', op: t.v, l, r: this.parseAdd() }; } else return l; }
  }
  parseAdd() { let l = this.parseMul(); for (; ;) { if (this.isOp('+') || this.isOp('-')) { const op = this.next().v; l = { t: 'bin', op, l, r: this.parseMul() }; } else return l; } }
  parseMul() { let l = this.parseUn(); for (; ;) { if (this.isOp('*') || this.isOp('/')) { const op = this.next().v; l = { t: 'bin', op, l, r: this.parseUn() }; } else return l; } }
  parseUn() { if (this.eatOp('-')) return { t: 'un', op: '-', e: this.parseUn() }; if (this.eatOp('+')) return this.parseUn(); return this.parseGeo(); }
  parseGeo() { let l = this.parsePostfix(); while (this.isOp(':')) { this.i++; l = { t: 'bin', op: ':', l, r: this.parsePostfix() }; } return l; }
  parsePostfix() {
    let e = this.parsePrimary();
    for (; ;) {
      if (this.isOp('[') && (e.t === 'var' || e.t === 'member' || e.t === 'index')) {
        this.i++; const idx = []; do idx.push(this.parseExpr()); while (this.eatOp(',')); this.expectOp(']');
        e = { t: 'index', base: e, idx };
      } else if (this.isOp('.') && this.peek(1).k === 'id') { this.i++; e = { t: 'member', base: e, field: this.next().v }; }
      else return e;
    }
  }
  parsePrimary() {
    const t = this.next();
    if (t.k === 'num') return { t: 'num', v: t.v, isInt: t.isInt };
    if (t.k === 'str') return { t: 'str', v: t.v };
    if (t.k === 'enum') return { t: 'enum', v: t.v };
    if (t.k === 'op' && t.v === '(') { const e = this.parseExpr(); this.expectOp(')'); return e; }
    if (t.k === 'op' && t.v === '{') {
      let type = null;
      if (this.peek().k === 'id' && this.isOp(':', 1)) { type = this.next().v; this.i++; }
      const fields = [];
      if (!this.isOp('}')) {
        do {
          const fn = this.ident();
          const val = this.parseExpr(); fields.push([fn, val]);
        } while (this.eatOp(','));
      }
      this.expectOp('}');
      return { t: 'agg', type, fields, line: t.line };
    }
    if (t.k === 'id') {
      if (t.v === 'TRUE') return { t: 'bool', v: true };
      if (t.v === 'FALSE') return { t: 'bool', v: false };
      if (KEYWORDS.has(t.v)) this.err(`Unexpected keyword ${t.v}`, t);
      if (this.isOp('(')) {
        this.i++; const args = [];
        if (!this.isOp(')')) { do args.push(this.parseExpr()); while (this.eatOp(',')); }
        this.expectOp(')'); return { t: 'call', name: t.v, raw: t.raw, args, line: t.line };
      }
      return { t: 'var', name: t.v, raw: t.raw, line: t.line };
    }
    if (t.k === 'nl' || t.k === 'eof') this.err('Expression expected', t);
    this.err(`Unexpected '${t.v}'`, t);
  }
}

// ---------------- Values ----------------
function isStruct(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function cloneVal(v) { if (Array.isArray(v)) return v.map(cloneVal); if (isStruct(v)) return Object.assign({}, v); return v; }
function isAxisVal(v) { return isStruct(v) && (v.$t === 'AXIS' || v.$t === 'E6AXIS' || (v.$t === 'AGG' && ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].some(k => k in v))); }
function fmtNum(v) { return Number.isInteger(v) ? String(v) : (Math.round(v * 1000) / 1000).toString(); }
function fmtVal(v) {
  if (v === undefined) return '—';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return fmtNum(v);
  if (typeof v === 'string') return v.startsWith('#') ? v : `"${v}"`;
  if (Array.isArray(v)) return `[${v.length}]`;
  if (isStruct(v)) return '{' + Object.keys(v).filter(k => k !== '$t' && v[k] !== undefined).map(k => `${k} ${fmtNum(v[k])}`).join(', ') + '}';
  return String(v);
}

// ---------------- Interpreter ----------------
class KrlInterp {
  constructor(host) {
    this.host = host; this.breakpoints = new Set();
    this.paused = false; this.stepMode = false; this.abortFlag = false; this.running = false;
    this.stmtCount = 0; this.globals = new Map(); this.stack = [];
  }
  err(msg) { throw new KrlError(msg, this.curLine, this.curFile); }

  // load and parse program files; throws KrlError on syntax error
  load(files) { // files: {cfg, dat, src, datName, srcName}
    this.files = files;
    const cfgP = new KrlParser(files.cfg, '$config.dat').parseDat();
    const datP = new KrlParser(files.dat, files.datName).parseDat();
    const routines = new KrlParser(files.src, files.srcName).parseSrc();
    this.routines = new Map(); for (const r of routines) {
      if (this.routines.has(r.name)) throw new KrlError(`Duplicate DEF ${r.name}`, r.line, r.file);
      this.routines.set(r.name, r);
    }
    this.main = routines[0]; this.cfgP = cfgP; this.datP = datP;
    return this;
  }
  async initData() {
    this.globals = new Map(); this.stack = [];
    this.host.installSystemVars(this);
    this.noGate = true;
    try {
      for (const s of this.cfgP.stmts) await this.execSimple(s, '$config.dat');
      for (const s of this.datP.stmts) await this.execSimple(s);
    } finally { this.noGate = false; }
  }
  async execSimple(s) { this.curLine = s.line; this.curFile = s.file; await this.exec(s); }

  sysVar(name, rec) { rec.name = name; rec.sys = true; this.globals.set(name, rec); }

  lookup(name, noThrow) {
    const fr = this.stack[this.stack.length - 1];
    if (fr && fr.locals.has(name)) return fr.locals.get(name);
    if (this.globals.has(name)) return this.globals.get(name);
    if (noThrow) return null;
    this.err(`Variable ${name} not declared`);
  }
  defaultVal(type, dims) {
    if (dims) { const n = dims.reduce((a, b) => a * b, 1); return new Array(n).fill(undefined); }
    return undefined;
  }
  declare(scope, name, type, dims, isConst) {
    const rec = { name, type, dims, value: this.defaultVal(type, dims), ro: false, isConst };
    scope.set(name, rec); return rec;
  }
  convert(v, type, cur) {
    if (v === undefined) this.err('Value not initialized');
    switch (type) {
      case 'INT': if (typeof v !== 'number') this.err(`Type mismatch: INT expected, got ${fmtVal(v)}`); return Math.round(v);
      case 'REAL': if (typeof v !== 'number') this.err(`Type mismatch: REAL expected, got ${fmtVal(v)}`); return v;
      case 'BOOL': if (typeof v !== 'boolean') this.err(`Type mismatch: BOOL expected, got ${fmtVal(v)}`); return v;
      case 'CHAR': if (typeof v !== 'string') this.err('Type mismatch: CHAR expected'); return v;
      case 'ENUM': return v;
    }
    const fields = STRUCTS[type];
    if (fields) {
      if (!isStruct(v)) this.err(`Type mismatch: ${type} expected, got ${fmtVal(v)}`);
      const out = { $t: type };
      if (cur && isStruct(cur) && v.$t === 'AGG') for (const k of fields) if (cur[k] !== undefined) out[k] = cur[k];
      let any = false;
      for (const k of fields) if (v[k] !== undefined) { out[k] = v[k]; any = true; }
      if (v.$t === 'AGG' || v.$t === type) for (const k of Object.keys(v)) if (k !== '$t' && !fields.includes(k)) this.err(`Component ${k} does not exist in ${type}`);
      if (!any && Object.keys(v).length > 1) this.err(`Type mismatch: cannot assign to ${type}`);
      return out;
    }
    return v;
  }

  // reference resolution for lvalues/rvalues
  ref(e) {
    if (e.t === 'var') {
      const rec = this.lookup(e.name);
      if (rec.alias) return rec.alias;
      return {
        type: rec.dims ? 'ARRAY' : rec.type, rec,
        get: () => { if (rec.get) return rec.get(); return rec.value; },
        set: (v) => {
          if (rec.ro || rec.isConst) this.err(`${rec.name} is write-protected`);
          if (rec.dims) this.err(`Cannot assign whole array ${rec.name}`);
          const cv = this.convert(v, rec.type, rec.get ? rec.get() : rec.value);
          if (rec.set) rec.set(cv); else rec.value = cv;
        }
      };
    }
    if (e.t === 'index') {
      if (e.base.t !== 'var') this.err('Invalid array access');
      const rec = this.lookup(e.base.name);
      if (!rec.dims && !rec.elemGet) this.err(`${rec.name} is not an array`);
      return {
        type: rec.type, rec, idxExpr: e.idx,
        get: async () => this._elemGet(rec, await this.evalIdx(rec, e.idx)),
        set: async (v) => this._elemSet(rec, await this.evalIdx(rec, e.idx), v),
        async: true
      };
    }
    if (e.t === 'member') {
      const b = this.ref(e.base); const f = e.field;
      return {
        type: 'MEMBER', async: true,
        get: async () => {
          const v = await b.get();
          if (!isStruct(v)) this.err(v === undefined ? 'Value not initialized' : `Not a structure`);
          if (!(f in v) && STRUCTS[v.$t] && !STRUCTS[v.$t].includes(f)) this.err(`Component ${f} does not exist in ${v.$t}`);
          return v[f];
        },
        set: async (val) => {
          let v = await b.get();
          const st = b.type === 'MEMBER' ? null : b.type;
          const stype = (isStruct(v) && v.$t) || st;
          if (STRUCTS[stype] && !STRUCTS[stype].includes(f)) this.err(`Component ${f} does not exist in ${stype}`);
          if (typeof val !== 'number') this.err(`Type mismatch for component ${f}`);
          v = isStruct(v) ? Object.assign({}, v) : { $t: stype };
          v[f] = (f === 'S' || f === 'T') ? Math.round(val) : val;
          v.$t = stype;
          await b.set(v);
        }
      };
    }
    this.err('Invalid variable reference');
  }
  async evalIdx(rec, idx) {
    const ii = []; for (const x of idx) { const v = await this.eval(x); if (typeof v !== 'number') this.err('Array index must be INT'); ii.push(Math.round(v)); }
    return ii;
  }
  _flat(rec, ii) {
    if (rec.elemGet) return ii[0];
    if (ii.length !== rec.dims.length) this.err(`Wrong number of indices for ${rec.name}`);
    let k = 0, mul = 1;
    for (let d = rec.dims.length - 1; d >= 0; d--) {
      if (ii[d] < 1 || ii[d] > rec.dims[d]) this.err(`Array index ${rec.name}[${ii.join(',')}] out of range`);
      k += (ii[d] - 1) * mul; mul *= rec.dims[d];
    }
    return k;
  }
  _elemGet(rec, ii) { if (rec.elemGet) return rec.elemGet(ii[0]); return rec.value[this._flat(rec, ii)]; }
  _elemSet(rec, ii, v) {
    if (rec.ro || rec.isConst) this.err(`${rec.name} is write-protected`);
    if (rec.elemSet) return rec.elemSet(ii[0], this.convert(v, rec.type));
    const k = this._flat(rec, ii); rec.value[k] = this.convert(v, rec.type, rec.value[k]);
  }
  async get(e) { const r = this.ref(e); return r.async ? await r.get() : r.get(); }

  isIntExpr(e) {
    switch (e.t) {
      case 'num': return e.isInt;
      case 'var': { const r = this.lookup(e.name, true); return !!r && !r.dims && r.type === 'INT'; }
      case 'index': { const r = e.base.t === 'var' && this.lookup(e.base.name, true); return !!r && r.type === 'INT'; }
      case 'member': return e.field === 'S' || e.field === 'T';
      case 'un': return e.op === '-' && this.isIntExpr(e.e);
      case 'bin': return ['+', '-', '*', '/'].includes(e.op) && this.isIntExpr(e.l) && this.isIntExpr(e.r);
      default: return false;
    }
  }

  async eval(e) {
    switch (e.t) {
      case 'num': return e.v;
      case 'str': return e.v;
      case 'bool': return e.v;
      case 'enum': return '#' + e.v;
      case 'var': case 'index': case 'member': {
        const v = await this.get(e);
        if (v === undefined) this.err(`Value of ${this.exprName(e)} not initialized`);
        return v;
      }
      case 'agg': {
        const o = { $t: e.type || 'AGG' };
        for (const [k, x] of e.fields) { const v = await this.eval(x); if (typeof v !== 'number') this.err(`Component ${k}: number expected`); o[k] = v; }
        if (e.type) return this.convert(o, e.type);
        return o;
      }
      case 'un': {
        const v = await this.eval(e.e);
        if (e.op === '-') { if (typeof v !== 'number') this.err('Number expected after -'); return -v; }
        if (typeof v !== 'boolean') this.err('NOT requires a BOOL operand'); return !v;
      }
      case 'bin': {
        if (e.op === 'AND' || e.op === 'OR') {
          const l = await this.eval(e.l); if (typeof l !== 'boolean') this.err(`${e.op} requires BOOL operands`);
          const r = await this.eval(e.r); if (typeof r !== 'boolean') this.err(`${e.op} requires BOOL operands`);
          return e.op === 'AND' ? (l && r) : (l || r);
        }
        const l = await this.eval(e.l), r = await this.eval(e.r);
        switch (e.op) {
          case 'EXOR': if (typeof l !== 'boolean' || typeof r !== 'boolean') this.err('EXOR requires BOOL operands'); return l !== r;
          case ':': return this.geo(l, r);
          case '==': return this.eq(l, r);
          case '<>': return !this.eq(l, r);
        }
        if (typeof l !== 'number' || typeof r !== 'number') this.err(`Operator ${e.op} requires numbers`);
        switch (e.op) {
          case '+': return l + r; case '-': return l - r; case '*': return l * r;
          case '/': if (r === 0) this.err('Division by zero');
            if (this.isIntExpr(e.l) && this.isIntExpr(e.r)) return Math.trunc(l / r); return l / r;
          case '<': return l < r; case '>': return l > r; case '<=': return l <= r; case '>=': return l >= r;
        }
        this.err('Unknown operator ' + e.op);
      }
      case 'call': return this.callFn(e, true);
    }
    this.err('Cannot evaluate expression');
  }
  exprName(e) { if (e.t === 'var') return e.raw || e.name; if (e.t === 'index') return this.exprName(e.base) + '[…]'; if (e.t === 'member') return this.exprName(e.base) + '.' + e.field; return 'expression'; }
  eq(l, r) {
    if (typeof l !== typeof r) this.err('Type mismatch in comparison');
    if (isStruct(l)) this.err('Structures cannot be compared');
    if (typeof l === 'number') return Math.abs(l - r) < 1e-9; return l === r;
  }
  geo(a, b) {
    if (!isStruct(a) || !isStruct(b)) this.err('Geometric operator : requires FRAME/POS operands');
    if (isAxisVal(a) || isAxisVal(b)) this.err('Geometric operator : cannot be used with AXIS values');
    const Tr = tmul(frameToT(a), frameToT(b)); const f = TtoFrame(Tr);
    const t = (a.$t === 'POS' || a.$t === 'E6POS') ? a.$t : 'FRAME';
    const o = Object.assign({ $t: t }, f);
    if (t !== 'FRAME') { if (a.S !== undefined) o.S = a.S; if (a.T !== undefined) o.T = a.T; }
    return o;
  }

  async callFn(e, needValue) {
    const name = e.name;
    const B = this.host.builtins;
    if (B[name]) {
      const fn = B[name];
      const args = [];
      if (fn.refArgs) { for (let i = 0; i < e.args.length; i++) args.push(fn.refArgs.includes(i) ? this.ref(e.args[i]) : await this.eval(e.args[i])); }
      else for (const a of e.args) args.push(await this.eval(a));
      if (fn.n !== undefined && args.length !== fn.n && !(fn.nmin !== undefined && args.length >= fn.nmin)) this.err(`${e.raw}: wrong number of arguments`);
      const v = await fn.f.call(this, args, this);
      if (needValue && v === undefined) this.err(`${e.raw} does not return a value`);
      return v;
    }
    const r = this.routines.get(name);
    if (!r) this.err(`Unknown function or subprogram ${e.raw}()`);
    if (needValue && !r.isFct) this.err(`${e.raw} is a DEF, not a DEFFCT – it has no return value`);
    if (e.args.length !== r.params.length) this.err(`${e.raw}: expected ${r.params.length} argument(s)`);
    const locals = new Map();
    for (let i = 0; i < r.params.length; i++) {
      const p = r.params[i], a = e.args[i];
      if (p.mode === 'OUT') {
        if (!['var', 'index', 'member'].includes(a.t)) this.err(`Parameter ${p.name} is :OUT – a variable is required`);
        const rr = this.ref(a);
        locals.set(p.name, { name: p.name, param: true, alias: { type: rr.type, get: rr.get, set: rr.set, async: rr.async } });
      } else {
        locals.set(p.name, { name: p.name, param: true, type: null, value: cloneVal(await this.eval(a)) });
      }
    }
    if (this.stack.length > 60) this.err('Stack overflow (too deep recursion)');
    const savedLine = this.curLine, savedFile = this.curFile;
    this.stack.push({ routine: r, locals });
    this.host.onStack && this.host.onStack(this.stack.map(f => f.routine.name));
    let ret;
    try {
      const sig = await this.execBlock(r.body);
      if (sig && sig.k === 'return') ret = sig.v;
      if (r.isFct && ret === undefined) { this.curLine = r.endLine; this.err(`DEFFCT ${r.name} ended without RETURN value`); }
    } finally {
      this.stack.pop();
      this.host.onStack && this.host.onStack(this.stack.map(f => f.routine.name));
    }
    this.curLine = savedLine; this.curFile = savedFile;
    if (r.isFct) return this.convert(ret, r.rtype);
    return undefined;
  }

  async gate(node, line) {
    this.curLine = line || node.line; this.curFile = node.file;
    if (this.noGate) return;
    this.host.setLine(this.curFile, this.curLine);
    if (this.abortFlag) throw ABORT;
    this.stmtCount++;
    const key = this.curFile + ':' + this.curLine;
    if (this.stepMode) this.paused = true;
    else if (this.breakpoints.has(key) && this.lastBp !== key) { this.paused = true; this.host.msg('info', `Breakpoint reached: line ${this.curLine}`); }
    this.lastBp = null;
    if (this.paused) {
      this.host.onState && this.host.onState();
      await this.host.waitUntil(() => !this.paused || this.abortFlag, true);
      if (this.abortFlag) throw ABORT;
      this.lastBp = key;
      this.host.onState && this.host.onState();
    } else if (this.stmtCount % 50 === 0) { await this.host.nextFrame(); if (this.abortFlag) throw ABORT; }
  }

  async execBlock(stmts) {
    for (const s of stmts) {
      const sig = await this.exec(s);
      if (sig) return sig;
    }
    return null;
  }

  async exec(s) {
    switch (s.t) {
      case 'decl': {
        this.curLine = s.line; this.curFile = s.file;
        const fr = this.stack[this.stack.length - 1];
        const scope = fr ? fr.locals : this.globals;
        for (const it of s.items) {
          const ex = scope.get(it.name);
          if (ex && ex.param) {
            if (ex.alias) { ex.declType = s.type; continue; }
            ex.type = s.type; ex.value = this.convert(ex.value, s.type); continue;
          }
          if (ex && !ex.sys && fr) this.err(`Variable ${it.name} declared twice`);
          if (ex && ex.sys) this.err(`${it.name} is a system variable`);
          const rec = this.declare(scope, it.name, s.type, it.dims, s.isConst);
          if (it.init) {
            const v = await this.eval(it.init);
            if (it.dims) this.err('Arrays cannot be initialized in the declaration');
            rec.value = this.convert(v, s.type);
          }
        }
        return null;
      }
      case 'signal': {
        this.curLine = s.line; this.curFile = s.file;
        const fr = this.stack[this.stack.length - 1]; const scope = fr ? fr.locals : this.globals;
        if (s.target.t !== 'index' || s.target.base.t !== 'var' || !['$IN', '$OUT'].includes(s.target.base.name)) this.err('SIGNAL must refer to $IN[n] or $OUT[n]');
        const rr = this.ref(s.target); const ii = await this.evalIdx(rr.rec, s.target.idx);
        const rec = rr.rec;
        scope.set(s.name, { name: s.name, type: 'BOOL', signal: `${rec.name}[${ii[0]}]`, alias: { type: 'BOOL', async: false, get: () => rec.elemGet(ii[0]), set: (v) => { if (rec.ro) this.err(`${s.name} (${rec.name}[${ii[0]}]) is write-protected`); rec.elemSet(ii[0], this.convert(v, 'BOOL')); } } });
        return null;
      }
      case 'assign': {
        await this.gate(s);
        const v = await this.eval(s.value);
        const r = this.ref(s.target);
        if (r.async) await r.set(cloneVal(v)); else r.set(cloneVal(v));
        return null;
      }
      case 'callst': {
        await this.gate(s);
        await this.callFn(s.call, false);
        return null;
      }
      case 'if': {
        await this.gate(s);
        const c = await this.evalBool(s.cond, 'IF');
        return await this.execBlock(c ? s.then : s.else);
      }
      case 'while': {
        for (; ;) {
          await this.gate(s);
          if (!(await this.evalBool(s.cond, 'WHILE'))) return null;
          const sig = await this.execBlock(s.body);
          if (sig) { if (sig.k === 'exit') return null; return sig; }
        }
      }
      case 'repeat': {
        for (; ;) {
          const sig = await this.execBlock(s.body);
          if (sig) { if (sig.k === 'exit') return null; return sig; }
          await this.gate(s, s.untilLine);
          if (await this.evalBool(s.cond, 'UNTIL')) return null;
        }
      }
      case 'for': {
        await this.gate(s);
        const ref = this.ref({ t: 'var', name: s.v });
        if (ref.rec && ref.rec.type !== 'INT') this.err('FOR counter must be an INT variable');
        const from = await this.eval(s.from), to = await this.eval(s.to);
        const step = s.step ? await this.eval(s.step) : 1;
        if (step === 0) this.err('STEP must not be 0');
        ref.set(from);
        for (; ;) {
          const i = ref.get();
          if (step > 0 ? i > to : i < to) return null;
          const sig = await this.execBlock(s.body);
          if (sig) { if (sig.k === 'exit') return null; return sig; }
          ref.set(ref.get() + step);
          await this.gate(s);
        }
      }
      case 'loop': {
        for (; ;) {
          const sig = await this.execBlock(s.body);
          if (sig) { if (sig.k === 'exit') return null; return sig; }
          await this.gate(s);
        }
      }
      case 'exit': await this.gate(s); return { k: 'exit' };
      case 'switch': {
        await this.gate(s);
        const v = await this.eval(s.e);
        for (const c of s.cases) {
          for (const cv of c.vals) if (this.eq(v, await this.eval(cv))) return await this.execBlock(c.body);
        }
        if (s.def) return await this.execBlock(s.def);
        return null;
      }
      case 'waitfor': {
        await this.gate(s);
        let err = null;
        await this.host.waitUntil(() => {
          if (this.abortFlag) return true;
          try { return this.evalSyncBool(s.cond); } catch (e) { err = e; return true; }
        });
        if (err) throw err;
        if (this.abortFlag) throw ABORT;
        return null;
      }
      case 'waitsec': {
        await this.gate(s);
        const t = await this.eval(s.e);
        if (typeof t !== 'number' || t < 0) this.err('WAIT SEC requires a positive number');
        await this.host.waitSec(t, () => this.abortFlag);
        if (this.abortFlag) throw ABORT;
        return null;
      }
      case 'halt': {
        await this.gate(s);
        this.paused = true; this.host.msg('warn', `HALT in line ${s.line} – press ▶ Start to continue`);
        this.host.onState && this.host.onState();
        await this.host.waitUntil(() => !this.paused || this.abortFlag, true);
        if (this.abortFlag) throw ABORT;
        return null;
      }
      case 'return': {
        await this.gate(s);
        const v = s.e ? await this.eval(s.e) : undefined;
        return { k: 'return', v };
      }
      case 'motion': {
        await this.gate(s);
        await this.motion(s);
        return null;
      }
    }
    this.err('Unknown statement');
  }
  async evalBool(e, what) {
    const v = await this.eval(e);
    if (typeof v !== 'boolean') this.err(`${what} condition must be BOOL`);
    return v;
  }
  // synchronous evaluation used for WAIT FOR polling (no function calls)
  evalSyncBool(e) {
    const ev = (x) => {
      switch (x.t) {
        case 'num': case 'bool': return x.v;
        case 'enum': return '#' + x.v;
        case 'var': { const rec = this.lookup(x.name); if (rec.alias) { if (rec.alias.async) this.err('Unsupported in WAIT FOR'); return rec.alias.get(); } return rec.get ? rec.get() : rec.value; }
        case 'index': { const rec = this.lookup(x.base.name); const ii = x.idx.map(i => Math.round(ev(i))); return this._elemGet(rec, ii); }
        case 'member': { const b = ev(x.base); return isStruct(b) ? b[x.field] : undefined; }
        case 'un': { const v = ev(x.e); return x.op === '-' ? -v : !v; }
        case 'bin': {
          const l = ev(x.l), r = ev(x.r);
          switch (x.op) {
            case 'AND': return l && r; case 'OR': return l || r; case 'EXOR': return l !== r;
            case '==': return l === r; case '<>': return l !== r; case '<': return l < r; case '>': return l > r;
            case '<=': return l <= r; case '>=': return l >= r; case '+': return l + r; case '-': return l - r;
            case '*': return l * r; case '/': return l / r;
          }
        }
      }
      this.err('Unsupported expression in WAIT FOR');
    };
    const v = ev(e);
    if (typeof v !== 'boolean') this.err('WAIT FOR condition must be BOOL');
    return v;
  }

  async motion(s) {
    const H = this.host;
    const tgt = await this.eval(s.target);
    if (!isStruct(tgt)) this.err(`${s.kw}: target must be a POS, E6POS, FRAME, AXIS or E6AXIS`);
    let plan;
    try {
      if (s.kind === 'CIRC') {
        const aux = await this.eval(s.aux);
        if (isAxisVal(aux) || isAxisVal(tgt)) this.err('CIRC requires Cartesian points');
        plan = H.robot.planCIRC(aux, tgt);
      } else if (s.kind === 'PTP' || s.kind === 'LIN') {
        if (isAxisVal(tgt)) {
          const q = H.robot.q.slice();
          ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].forEach((k, i) => { if (tgt[k] !== undefined) q[i] = tgt[k]; });
          plan = s.kind === 'PTP' ? H.robot.planPTPJoints(q) : H.robot.planLINJoints(q);
        } else {
          plan = s.kind === 'PTP' ? H.robot.planPTPCart(tgt) : H.robot.planLIN(tgt);
        }
      } else { // relative
        if (isAxisVal(tgt)) {
          if (s.kind === 'LIN_REL') this.err('LIN_REL requires a Cartesian offset');
          const q = H.robot.q.slice();
          ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].forEach((k, i) => { if (tgt[k] !== undefined) q[i] += tgt[k]; });
          plan = H.robot.planPTPJoints(q);
        } else {
          const abs = H.robot.relTarget(tgt, s.rel || 'BASE');
          plan = s.kind === 'PTP_REL' ? H.robot.planPTPCart(abs) : H.robot.planLIN(abs);
        }
      }
    } catch (e) {
      if (e.krl) { e.line = this.curLine; e.file = this.curFile; throw e; }
      throw new KrlError(e.message, this.curLine, this.curFile);
    }
    await H.execMotion(plan, s.kw);
    if (this.abortFlag) throw ABORT;
  }

  async run(stepMode) {
    this.abortFlag = false; this.paused = false; this.stepMode = !!stepMode; this.running = true; this.stmtCount = 0;
    try {
      await this.initData();
      this.stack = [{ routine: this.main, locals: new Map() }];
      if (this.main.params.length) throw new KrlError('Main DEF must not have parameters', this.main.line, this.main.file);
      this.host.onStack && this.host.onStack([this.main.name]);
      await this.execBlock(this.main.body);
      this.curLine = this.main.endLine; this.host.setLine(this.main.file, this.main.endLine);
      return { ok: true };
    } catch (e) {
      if (e === ABORT) return { aborted: true };
      if (e.krl) return { error: e };
      console.error(e);
      return { error: new KrlError('Internal error: ' + e.message, this.curLine, this.curFile) };
    } finally {
      this.running = false; this.paused = false;
    }
  }
}
