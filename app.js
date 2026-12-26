/* =========================================================
   مُتَشَابِهَات — Complete Quran Mutashabihat Quiz Engine
   100% offline | Verified Hafs 'an 'Asim data | Zero deps
   ========================================================= */
(function () {
  "use strict";

  const DATA = window.MUTASHABIHAT_DATA;
  if (!DATA) {
    document.body.innerHTML =
      '<div style="padding:40px;text-align:center;font-family:sans-serif">تعذّر تحميل بيانات المتشابهات.</div>';
    return;
  }

  /* ---------------------------------------------------------
     Constants & Labels
     --------------------------------------------------------- */
  const STORAGE_KEY = "mutashabihat_quran_v2";
  const CAT_LABELS = {
    diff: "فروق الألفاظ والحروف",
    opening: "بدايات الآيات والصدور",
    ending: "خواتيم الآيات والفواصل",
    pair: "الثنائيات المتشابهة",
    exact: "آيات متكررة حرفياً",
    sequence: "متشابهات السياق المتتالي",
  };
  const QTYPE_LABELS = {
    which_surah: "تحديد السورة",
    pick_exact: "تمييز اللفظ الدقيق",
    complete_verse: "إكمال الآية المتشابهة",
    count_occurrences: "إحصاء المواضع",
  };
  const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

  const DIACRITICS_RE =
    /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200c\u200d\ufeff]/g;
  const ORNAMENT_RE = /[۞۩\u06dd\u06de\u06e9\ufeff]/g;

  /* ---------------------------------------------------------
     Helpers
     --------------------------------------------------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function toArNum(n) {
    return String(n).replace(/\d/g, (d) => AR_DIGITS[+d]);
  }

  function toArNumFmt(n) {
    return Number(n)
      .toLocaleString("en-US")
      .replace(/,/g, "٬")
      .replace(/\d/g, (d) => AR_DIGITS[+d]);
  }

  function formatMawdi(n) {
    if (n === 1) return "موضع واحد";
    if (n === 2) return "موضعان";
    if (n >= 3 && n <= 10) return `${toArNum(n)} مواضع`;
    return `${toArNum(n)} موضعاً`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normAr(text) {
    return String(text || "")
      .replace(ORNAMENT_RE, "")
      .replace(DIACRITICS_RE, "")
      .replace(/[ٱأإآ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/[^\u0621-\u064A\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isRealWord(tok) {
    return normAr(tok).length > 0;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* ---------------------------------------------------------
     Persistent State
     --------------------------------------------------------- */
  const defaultState = {
    theme: "light",
    script: "uthmani",
    bookmarks: [],
    mistakes: {}, // groupIdx -> count
    stats: {
      total: 0,
      correct: 0,
      bestStreak: 0,
      byJuz: {}, // "1".."30" -> [total, correct]
      byCat: {}, // cat -> [total, correct]
    },
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      const parsed = JSON.parse(raw);
      return {
        theme: parsed.theme === "dark" ? "dark" : "light",
        script: parsed.script === "simple" ? "simple" : "uthmani",
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
        mistakes: parsed.mistakes && typeof parsed.mistakes === "object" ? parsed.mistakes : {},
        stats: {
          total: parsed.stats?.total || 0,
          correct: parsed.stats?.correct || 0,
          bestStreak: parsed.stats?.bestStreak || 0,
          byJuz: parsed.stats?.byJuz || {},
          byCat: parsed.stats?.byCat || {},
        },
      };
    } catch {
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage unavailable (private mode etc.)
    }
  }

  const state = loadState();
  const bookmarkSet = new Set(state.bookmarks);

  /* ---------------------------------------------------------
     Pre-index Groups & Ayahs
     --------------------------------------------------------- */
  const surahs = DATA.surahs;
  const rawAyahs = DATA.ayahs;

  function getAyahText(ref, script = state.script) {
    const a = rawAyahs[ref];
    if (!a) return "";
    return script === "simple" && a[3] ? a[3] : a[0];
  }

  function getSeqText(seq, script = state.script) {
    return seq.map((r) => getAyahText(r, script)).join(" ۝ ");
  }

  function getAyahJuz(ref) {
    return rawAyahs[ref] ? rawAyahs[ref][1] : 1;
  }

  function getAyahPage(ref) {
    return rawAyahs[ref] ? rawAyahs[ref][2] : 1;
  }

  function parseRef(ref) {
    const [s, a] = ref.split(":");
    return { s: +s, a: +a };
  }

  function getSurahName(sn) {
    return surahs[String(sn)] ? surahs[String(sn)][1] : `سورة ${sn}`;
  }

  function formatRefLabel(seq, hideAyah = false) {
    const first = parseRef(seq[0]);
    const sn = getSurahName(first.s);
    if (hideAyah) return `سورة ${sn}`;
    if (seq.length === 1) return `${sn} (${toArNum(first.a)})`;
    const last = parseRef(seq[seq.length - 1]);
    return `${sn} (${toArNum(first.a)}–${toArNum(last.a)})`;
  }

  const GROUPS = DATA.groups.map((g, idx) => {
    const [cat, src, ctx, refs, shared, tip] = g;
    const juzSet = new Set();
    const surahSet = new Set();
    let searchText = shared ? shared + " " : "";
    if (tip) searchText += normAr(tip) + " ";
    for (const seq of refs) {
      const first = parseRef(seq[0]);
      surahSet.add(first.s);
      searchText += normAr(getSurahName(first.s)) + " ";
      for (const r of seq) {
        juzSet.add(getAyahJuz(r));
        searchText += normAr(rawAyahs[r]?.[0] || "") + " ";
      }
    }
    return {
      idx,
      cat,
      src, // 'c' curated, 'a' algo
      ctx: !!ctx,
      refs,
      shared: shared || "",
      tip: tip || "",
      juz: Array.from(juzSet).sort((a, b) => a - b),
      surahs: Array.from(surahSet).sort((a, b) => a - b),
      searchText,
    };
  });

  const ALL_SURAH_NUMS = Object.keys(surahs)
    .map(Number)
    .sort((a, b) => a - b);

  const GROUPS_BY_JUZ_COUNT = {};
  for (let j = 1; j <= 30; j++) GROUPS_BY_JUZ_COUNT[j] = 0;
  for (const g of GROUPS) {
    for (const j of g.juz) GROUPS_BY_JUZ_COUNT[j]++;
  }

  /* ---------------------------------------------------------
     Word-Level Diff Highlighter (LCS against counterpart)
     --------------------------------------------------------- */
  function lcsKeepMask(wordsA, wordsB) {
    const n = wordsA.length;
    const m = wordsB.length;
    // Fast cap for extremely long verses (rare)
    if (n * m > 22000) {
      const setB = new Set(wordsB);
      return wordsA.map((w) => setB.has(w));
    }
    const dp = new Array(n + 1);
    for (let i = 0; i <= n; i++) dp[i] = new Uint16Array(m + 1);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        if (wordsA[i] === wordsB[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
        else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
    const keep = new Array(n).fill(false);
    let i = 0,
      j = 0;
    while (i < n && j < m) {
      if (wordsA[i] === wordsB[j]) {
        keep[i] = true;
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        i++;
      } else {
        j++;
      }
    }
    return keep;
  }

  function renderHighlightedSeq(seq, counterpartSeqs, includeAyahMarker = true) {
    const primaryTokens = getSeqText(seq).split(/\s+/).filter(Boolean);
    if (!counterpartSeqs || counterpartSeqs.length === 0) {
      return renderTokensPlain(seq, includeAyahMarker);
    }

    // Build real-word arrays for diffing (skip punctuation marks like ۖ ۗ ۚ)
    const normTokens = primaryTokens.map((t) => normAr(t));
    const wordIndices = [];
    const wordNorms = [];
    normTokens.forEach((nt, idx) => {
      if (nt.length > 0) {
        wordIndices.push(idx);
        wordNorms.push(nt);
      }
    });

    // If all verses are identical normalized, don't highlight anything
    const selfStr = wordNorms.join(" ");
    const othersNorms = counterpartSeqs.map((cs) =>
      getSeqText(cs)
        .split(/\s+/)
        .map((t) => normAr(t))
        .filter((x) => x.length > 0)
    );
    const diffOthers = othersNorms.filter((o) => o.join(" ") !== selfStr);
    if (diffOthers.length === 0) {
      return renderTokensPlain(seq, includeAyahMarker);
    }

    // Pick closest counterpart for clearest minimal diff highlight
    let bestKeep = null;
    let bestShared = -1;
    for (const o of diffOthers) {
      const keep = lcsKeepMask(wordNorms, o);
      const shared = keep.reduce((s, v) => s + (v ? 1 : 0), 0);
      if (shared > bestShared) {
        bestShared = shared;
        bestKeep = keep;
      }
    }

    const diffSet = new Set();
    if (bestKeep && bestShared >= 1) {
      bestKeep.forEach((isSame, k) => {
        if (!isSame) diffSet.add(wordIndices[k]);
      });
    }

    // Avoid highlighting 90% of a huge verse if overlap is tiny
    if (diffSet.size > 0 && diffSet.size / Math.max(1, wordNorms.length) > 0.72) {
      return renderTokensPlain(seq, includeAyahMarker);
    }

    let html = "";
    let inMark = false;
    let markBuf = [];
    const flush = () => {
      if (markBuf.length > 0) {
        html += `<mark class="diff-word">${markBuf.join(" ")}</mark> `;
        markBuf = [];
      }
      inMark = false;
    };

    let seqIdx = 0;
    for (let i = 0; i < primaryTokens.length; i++) {
      const tok = primaryTokens[i];
      if (tok === "۝") {
        flush();
        if (includeAyahMarker && seq[seqIdx]) {
          html += `<span class="ayah-end">﴿${toArNum(parseRef(seq[seqIdx]).a)}﴾</span> `;
        } else {
          html += `<span class="ayah-end"> • </span> `;
        }
        seqIdx++;
        continue;
      }
      const isDiff = diffSet.has(i);
      if (isDiff) {
        inMark = true;
        markBuf.push(escapeHtml(tok));
      } else {
        // Keep tiny pause marks adjacent inside non-diff flow
        if (inMark && !isRealWord(tok)) {
          flush();
          html += `${escapeHtml(tok)} `;
        } else {
          flush();
          html += `${escapeHtml(tok)} `;
        }
      }
    }
    flush();

    if (includeAyahMarker) {
      const lastRef = parseRef(seq[seq.length - 1]);
      html += `<span class="ayah-end">﴿${toArNum(lastRef.a)}﴾</span>`;
    }
    return html.trim();
  }

  function renderTokensPlain(seq, includeAyahMarker = true) {
    const parts = seq.map((r) => {
      const num = parseRef(r).a;
      const txt = escapeHtml(getAyahText(r));
      return includeAyahMarker
        ? `${txt} <span class="ayah-end">﴿${toArNum(num)}﴾</span>`
        : txt;
    });
    return parts.join(" ");
  }

  /* ---------------------------------------------------------
     Question Generator (4 Authentic Question Modes)
     --------------------------------------------------------- */
  function getNormWords(seq) {
    return getSeqText(seq)
      .split(/\s+/)
      .map((t) => normAr(t))
      .filter((x) => x.length > 0);
  }

  function getDisplayWordsWithNorm(seq) {
    const toks = getSeqText(seq).split(/\s+/).filter(Boolean);
    const out = [];
    for (const t of toks) {
      if (t === "۝") continue;
      const n = normAr(t);
      if (n.length > 0) out.push({ d: t, n, raw: toks });
    }
    return { toks, words: out };
  }

  function commonPrefixWordCount(wordArrays) {
    if (wordArrays.length < 2) return 0;
    const minL = Math.min(...wordArrays.map((w) => w.length));
    let p = 0;
    for (let i = 0; i < minL; i++) {
      const ref = wordArrays[0][i];
      if (wordArrays.every((w) => w[i] === ref)) p++;
      else break;
    }
    return p;
  }

  function buildContinuationFromPrefix(seq, pfxLen) {
    const toks = getSeqText(seq).split(/\s+/).filter((t) => t && t !== "۝");
    let seenWords = 0;
    let startIdx = toks.length;
    for (let i = 0; i < toks.length; i++) {
      if (normAr(toks[i]).length > 0) {
        if (seenWords === pfxLen) {
          startIdx = i;
          break;
        }
        seenWords++;
      }
    }
    const stemToks = toks.slice(0, startIdx);
    const tailToks = toks.slice(startIdx);
    // Keep tail crisp (up to 16 tokens for readability on mobile)
    const clipped = tailToks.length > 18;
    const displayTail = clipped ? tailToks.slice(0, 16).join(" ") + " ..." : tailToks.join(" ");
    return {
      stem: stemToks.join(" "),
      tail: displayTail,
      normTail: normAr(tailToks.slice(0, 12).join(" ")),
    };
  }

  function pickDistinctNormalizedSeqs(group) {
    const map = new Map();
    for (const seq of group.refs) {
      const key = getNormWords(seq).join(" ");
      if (!map.has(key)) map.set(key, seq);
    }
    return Array.from(map.values());
  }

  function pickSurahDistractors(targetSurah, groupSurahs, needed) {
    const used = new Set([targetSurah]);
    const out = [];
    // 1. Prefer OTHER surahs from the exact same Mutashabihat group!
    for (const s of shuffle(groupSurahs)) {
      if (!used.has(s) && out.length < needed) {
        used.add(s);
        out.push(s);
      }
    }
    // 2. Pad with nearby Surahs in Mushaf order (realistic distractors!)
    if (out.length < needed) {
      const nearby = ALL_SURAH_NUMS.filter((s) => !used.has(s)).sort(
        (a, b) => Math.abs(a - targetSurah) - Math.abs(b - targetSurah)
      );
      const pool = shuffle(nearby.slice(0, 20));
      for (const s of pool) {
        if (out.length >= needed) break;
        used.add(s);
        out.push(s);
      }
    }
    return out;
  }

  function makeWhichSurahQ(group, hideAyah, preferJuz = null) {
    // Only pick a verse whose exact text belongs to ONE surah inside this group
    const textToSurahs = new Map();
    for (const seq of group.refs) {
      const key = getNormWords(seq).join(" ");
      const s = parseRef(seq[0]).s;
      if (!textToSurahs.has(key)) textToSurahs.set(key, new Set());
      textToSurahs.get(key).add(s);
    }
    const candidates = group.refs.filter((seq) => {
      const key = getNormWords(seq).join(" ");
      return textToSurahs.get(key).size === 1;
    });
    if (candidates.length === 0) return null;

    const juzMatches =
      preferJuz && preferJuz.size > 0
        ? candidates.filter((seq) => preferJuz.has(getAyahJuz(seq[0])))
        : [];
    const pickPool = juzMatches.length > 0 ? juzMatches : candidates;
    const targetSeq = pickPool[Math.floor(Math.random() * pickPool.length)];
    const targetSurah = parseRef(targetSeq[0]).s;
    const dist = pickSurahDistractors(targetSurah, group.surahs, 3);
    const options = shuffle([targetSurah, ...dist]).map((s) => ({
      id: String(s),
      label: `سورة ${getSurahName(s)}`,
      isQuran: false,
      correct: s === targetSurah,
    }));

    return {
      groupIdx: group.idx,
      type: "which_surah",
      cat: group.cat,
      targetSeq,
      hideAyah,
      promptHtml: "في أيّ سورة وردت هذه الآية بهذا اللفظ الدقيق؟",
      verseHtml: renderTokensPlain(targetSeq, false),
      clue: hideAyah
        ? ""
        : targetSeq.length === 1
        ? `رقم الآية: ${toArNum(parseRef(targetSeq[0]).a)} • الجزء ${toArNum(getAyahJuz(targetSeq[0]))}`
        : `الآيات: ${toArNum(parseRef(targetSeq[0]).a)}–${toArNum(parseRef(targetSeq[targetSeq.length - 1]).a)}`,
      options,
      twoCol: true,
    };
  }

  function makePickExactQ(group, hideAyah, preferJuz = null) {
    // Requires >= 2 distinct texts across distinct surahs
    const distinct = pickDistinctNormalizedSeqs(group);
    if (distinct.length < 2) return null;
    const bySurah = new Map();
    for (const seq of distinct) {
      const s = parseRef(seq[0]).s;
      if (!bySurah.has(s)) bySurah.set(s, seq);
    }
    const uniqueSurahSeqs = Array.from(bySurah.values());
    if (uniqueSurahSeqs.length < 2) return null;

    const juzMatches =
      preferJuz && preferJuz.size > 0
        ? uniqueSurahSeqs.filter((seq) => preferJuz.has(getAyahJuz(seq[0])))
        : [];
    const targetSeq =
      juzMatches.length > 0
        ? juzMatches[Math.floor(Math.random() * juzMatches.length)]
        : uniqueSurahSeqs[Math.floor(Math.random() * uniqueSurahSeqs.length)];
    const rest = shuffle(uniqueSurahSeqs.filter((x) => x !== targetSeq)).slice(0, 3);
    const picked = [targetSeq, ...rest];
    const targetSurah = parseRef(targetSeq[0]).s;
    const targetAyahLabel = hideAyah
      ? `سورة ${getSurahName(targetSurah)}`
      : `سورة ${getSurahName(targetSurah)} (${toArNum(parseRef(targetSeq[0]).a)})`;

    const options = shuffle(picked).map((seq) => {
      const isCorrect = seq === targetSeq;
      const others = picked.filter((x) => x !== seq);
      return {
        id: seq.join(","),
        seq,
        label: getSeqText(seq),
        diffHtml: renderHighlightedSeq(seq, others, false),
        revealRef: formatRefLabel(seq, false),
        isQuran: true,
        correct: isCorrect,
      };
    });

    return {
      groupIdx: group.idx,
      type: "pick_exact",
      cat: group.cat,
      targetSeq,
      pickedSeqs: picked,
      hideAyah,
      promptHtml: `أيّ النصوص التالية هو اللفظ الصحيح الوارد في <span class="surah-target">${escapeHtml(targetAyahLabel)}</span>؟`,
      verseHtml: "",
      clue: "",
      options,
      twoCol: false,
    };
  }

  function makeCompleteVerseQ(group, hideAyah, preferJuz = null) {
    const distinct = pickDistinctNormalizedSeqs(group);
    if (distinct.length < 2) return null;

    // Pick 2..4 distinct verses sharing the longest possible opening prefix
    let subset = shuffle(distinct).slice(0, 4);
    let pfx = commonPrefixWordCount(subset.map(getNormWords));
    if (pfx < 2 && subset.length > 2) {
      let bestPair = null;
      let bestP = 0;
      for (let i = 0; i < distinct.length; i++) {
        for (let j = i + 1; j < distinct.length; j++) {
          const p = commonPrefixWordCount([getNormWords(distinct[i]), getNormWords(distinct[j])]);
          if (p > bestP) {
            bestP = p;
            bestPair = [distinct[i], distinct[j]];
          }
        }
      }
      if (!bestPair || bestP < 2) return null;
      subset = bestPair;
      pfx = bestP;
    }
    if (pfx < 2) return null;

    const built = subset.map((seq) => ({ seq, ...buildContinuationFromPrefix(seq, pfx) }));
    const valid = [];
    const seenTail = new Set();
    for (const b of built) {
      if (b.tail.trim().length > 0 && b.normTail.length > 0 && !seenTail.has(b.normTail)) {
        seenTail.add(b.normTail);
        valid.push(b);
      }
    }
    if (valid.length < 2) return null;

    const juzMatches =
      preferJuz && preferJuz.size > 0
        ? valid.filter((v) => preferJuz.has(getAyahJuz(v.seq[0])))
        : [];
    const targetItem =
      juzMatches.length > 0
        ? juzMatches[Math.floor(Math.random() * juzMatches.length)]
        : valid[0];
    const targetSurah = parseRef(targetItem.seq[0]).s;
    const allSameSurah = new Set(valid.map((v) => parseRef(v.seq[0]).s)).size < valid.length;
    const surahCue =
      hideAyah && !allSameSurah
        ? `سورة ${getSurahName(targetSurah)}`
        : `سورة ${getSurahName(targetSurah)} (${toArNum(parseRef(targetItem.seq[0]).a)})`;

    const options = shuffle(valid).map((b) => ({
      id: b.seq.join(","),
      seq: b.seq,
      label: b.tail,
      revealRef: formatRefLabel(b.seq, false),
      isQuran: true,
      correct: b === targetItem,
    }));

    return {
      groupIdx: group.idx,
      type: "complete_verse",
      cat: group.cat,
      targetSeq: targetItem.seq,
      stemPfxLen: pfx,
      hideAyah,
      promptHtml: `كيف تُكمل هذه الآية في <span class="surah-target">${escapeHtml(surahCue)}</span>؟`,
      verseHtml: `${escapeHtml(targetItem.stem)} <span class="ellipsis-blank">...</span>`,
      clue: hideAyah ? "" : `الجزء ${toArNum(getAyahJuz(targetItem.seq[0]))}`,
      options,
      twoCol: false,
    };
  }

  function makeCountOccurrencesQ(group) {
    if (group.cat !== "exact") return null;
    const distinct = pickDistinctNormalizedSeqs(group);
    if (distinct.length !== 1) return null;
    const count = group.refs.length;
    if (count < 2) return null;

    const choices = new Set([count]);
    const candidates = [count - 2, count - 1, count + 1, count + 2, count + 3].filter(
      (c) => c >= 2
    );
    for (const c of shuffle(candidates)) {
      if (choices.size >= 4) break;
      choices.add(c);
    }
    let bump = count + 4;
    while (choices.size < 4) choices.add(bump++);

    const options = Array.from(choices)
      .sort((a, b) => a - b)
      .map((c) => ({
        id: String(c),
        label: formatMawdi(c),
        isQuran: false,
        correct: c === count,
      }));

    return {
      groupIdx: group.idx,
      type: "count_occurrences",
      cat: group.cat,
      targetSeq: group.refs[0],
      hideAyah: true,
      promptHtml: "كم مرّةً وردت هذه الآية حرفياً بهذا اللفظ في القرآن الكريم؟",
      verseHtml: renderTokensPlain(group.refs[0], false),
      clue: "",
      options,
      twoCol: true,
    };
  }

  function refreshQuestionForScript(q) {
    if (!q) return;
    if (q.type === "which_surah" || q.type === "count_occurrences") {
      q.verseHtml = renderTokensPlain(q.targetSeq, false);
    } else if (q.type === "pick_exact" && q.pickedSeqs) {
      q.options.forEach((opt) => {
        if (!opt.seq) return;
        const others = q.pickedSeqs.filter((x) => x.join(",") !== opt.seq.join(","));
        opt.label = getSeqText(opt.seq);
        opt.diffHtml = renderHighlightedSeq(opt.seq, others, false);
      });
    } else if (q.type === "complete_verse" && q.stemPfxLen) {
      const targetBuilt = buildContinuationFromPrefix(q.targetSeq, q.stemPfxLen);
      q.verseHtml = `${escapeHtml(targetBuilt.stem)} <span class="ellipsis-blank">...</span>`;
      q.options.forEach((opt) => {
        if (opt.seq) {
          opt.label = buildContinuationFromPrefix(opt.seq, q.stemPfxLen).tail;
        }
      });
    }
  }

  function generateQuestion(group, preferredType, hideAyah, preferJuz = null) {
    const builders = {
      which_surah: () => makeWhichSurahQ(group, hideAyah, preferJuz),
      pick_exact: () => makePickExactQ(group, hideAyah, preferJuz),
      complete_verse: () => makeCompleteVerseQ(group, hideAyah, preferJuz),
      count_occurrences: () => makeCountOccurrencesQ(group),
    };

    if (preferredType !== "mixed" && builders[preferredType]) {
      const q = builders[preferredType]();
      if (q) return q;
    }

    let order;
    if (group.cat === "exact") {
      order = ["count_occurrences", "pick_exact"];
    } else if (group.cat === "opening" || group.cat === "ending") {
      order = Math.random() < 0.55
        ? ["complete_verse", "pick_exact", "which_surah"]
        : ["pick_exact", "complete_verse", "which_surah"];
    } else if (group.cat === "diff" || group.cat === "pair") {
      const r = Math.random();
      order =
        r < 0.42
          ? ["pick_exact", "complete_verse", "which_surah"]
          : r < 0.74
          ? ["which_surah", "pick_exact", "complete_verse"]
          : ["complete_verse", "pick_exact", "which_surah"];
    } else {
      order = ["pick_exact", "which_surah", "complete_verse"];
    }

    for (const t of order) {
      const q = builders[t]();
      if (q) return q;
    }
    return null;
  }

  /* ---------------------------------------------------------
     Toast
     --------------------------------------------------------- */
  let toastTimer = null;
  function showToast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("is-shown");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-shown"), 2400);
  }

  /* ---------------------------------------------------------
     Theme & Script Toggles
     --------------------------------------------------------- */
  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    $("#theme-icon-moon").hidden = theme === "dark";
    $("#theme-icon-sun").hidden = theme !== "dark";
    saveState();
  }

  function applyScript(script) {
    state.script = script;
    document.body.setAttribute("data-script", script);
    $("#script-toggle-label").textContent = script === "uthmani" ? "عثماني" : "إملائي";
    saveState();
    // Refresh current visible view smoothly
    if (!$("#quiz-arena").hidden && quiz) {
      refreshQuestionForScript(quiz.questions[quiz.idx]);
      renderCurrentQuestion();
    }
    if ($("#view-encyclopedia").classList.contains("is-active")) {
      renderEncyclopedia(false);
    }
    if ($("#view-review").classList.contains("is-active")) {
      renderReview();
    }
  }

  /* ---------------------------------------------------------
     Navigation & Badges
     --------------------------------------------------------- */
  function updateBadges() {
    const mCount = Object.keys(state.mistakes).length;
    const bCount = bookmarkSet.size;
    $("#nav-mistakes-badge").textContent = mCount > 0 ? toArNum(mCount) : "";
    $("#mistakes-tab-count").textContent = toArNum(mCount);
    $("#bookmarks-tab-count").textContent = toArNum(bCount);
  }

  function switchView(viewName) {
    $$(".nav-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.view === viewName);
    });
    $$(".view-panel").forEach((p) => {
      p.classList.toggle("is-active", p.id === `view-${viewName}`);
    });
    if (viewName === "encyclopedia") renderEncyclopedia(false);
    if (viewName === "review") renderReview();
    if (viewName === "stats") renderStats();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------------------------------------------------------
     Quiz Configurator
     --------------------------------------------------------- */
  const cfg = {
    scope: "all", // all | juz | surah | mistakes | bookmarks
    juz: new Set([30]),
    surah: 2,
    cat: "all",
    qtype: "mixed",
    source: "all", // all | curated
    count: 20, // 0 = marathon
    timer: false,
    hideAyah: false,
  };

  function getFilteredPool(overrides = null) {
    const c = overrides ? { ...cfg, ...overrides } : cfg;
    return GROUPS.filter((g) => {
      if (c.source === "curated" && g.src !== "curated") return false;
      if (c.cat !== "all" && g.cat !== c.cat) return false;
      if (c.qtype === "count_occurrences" && g.cat !== "exact") return false;
      if (c.scope === "juz") {
        if (!c.juz || c.juz.size === 0) return false;
        if (!g.juz.some((j) => c.juz.has(j))) return false;
      } else if (c.scope === "surah") {
        if (!g.surahs.includes(Number(c.surah))) return false;
      } else if (c.scope === "mistakes") {
        if (!state.mistakes[g.idx]) return false;
      } else if (c.scope === "bookmarks") {
        if (!bookmarkSet.has(g.idx)) return false;
      }
      return true;
    });
  }

  function refreshConfigUI() {
    $("#scope-juz-picker").classList.toggle("is-visible", cfg.scope === "juz");
    $("#scope-surah-picker").classList.toggle("is-visible", cfg.scope === "surah");
    const pool = getFilteredPool();
    $("#cfg-available-count").textContent = toArNumFmt(pool.length);
    $("#start-quiz-btn").disabled = pool.length === 0;
  }

  function initConfigurator() {
    $("#stat-total-groups").textContent = toArNumFmt(DATA.meta.totalGroups);
    $("#stat-total-surahs").textContent = toArNumFmt(DATA.meta.surahsCovered);
    $("#stat-total-ayahs").textContent = toArNumFmt(DATA.meta.totalAyahs);

    // Build 30-Juz chips
    const juzWrap = $("#cfg-juz-chips");
    for (let j = 1; j <= 30; j++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "juz-chip" + (cfg.juz.has(j) ? " is-selected" : "");
      btn.textContent = toArNum(j);
      btn.title = `الجزء ${toArNum(j)} (${toArNum(GROUPS_BY_JUZ_COUNT[j])} مجموعة)`;
      btn.addEventListener("click", () => {
        if (cfg.juz.has(j)) {
          if (cfg.juz.size > 1) cfg.juz.delete(j);
        } else {
          cfg.juz.add(j);
        }
        btn.classList.toggle("is-selected", cfg.juz.has(j));
        refreshConfigUI();
      });
      juzWrap.appendChild(btn);
    }

    // Build Surah selects (for config + encyclopedia)
    const cfgSurahSel = $("#cfg-surah-select");
    const encySurahSel = $("#ency-surah-filter");
    const encyJuzSel = $("#ency-juz-filter");
    for (let j = 1; j <= 30; j++) {
      const opt = document.createElement("option");
      opt.value = String(j);
      opt.textContent = `الجزء ${toArNum(j)} (${toArNum(GROUPS_BY_JUZ_COUNT[j])})`;
      encyJuzSel.appendChild(opt);
    }

    for (const sn of ALL_SURAH_NUMS) {
      const count = GROUPS.filter((g) => g.surahs.includes(sn)).length;
      if (count === 0) continue;
      const opt1 = document.createElement("option");
      opt1.value = String(sn);
      opt1.textContent = `${toArNum(sn)}. سورة ${getSurahName(sn)} (${toArNum(count)} متشابهة)`;
      if (sn === cfg.surah) opt1.selected = true;
      cfgSurahSel.appendChild(opt1);

      const opt2 = document.createElement("option");
      opt2.value = String(sn);
      opt2.textContent = `${toArNum(sn)}. ${getSurahName(sn)}`;
      encySurahSel.appendChild(opt2);
    }

    // Segmented button handlers
    $$("#cfg-scope-btns .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        cfg.scope = btn.dataset.scope;
        $$("#cfg-scope-btns .seg-btn").forEach((b) =>
          b.classList.toggle("is-selected", b === btn)
        );
        refreshConfigUI();
      });
    });

    $$("#cfg-source-btns .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        cfg.source = btn.dataset.source;
        $$("#cfg-source-btns .seg-btn").forEach((b) =>
          b.classList.toggle("is-selected", b === btn)
        );
        refreshConfigUI();
      });
    });

    $$("#cfg-count-btns .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        cfg.count = Number(btn.dataset.count);
        $$("#cfg-count-btns .seg-btn").forEach((b) =>
          b.classList.toggle("is-selected", b === btn)
        );
      });
    });

    cfgSurahSel.addEventListener("change", () => {
      cfg.surah = Number(cfgSurahSel.value);
      refreshConfigUI();
    });
    $("#cfg-cat-select").addEventListener("change", (e) => {
      cfg.cat = e.target.value;
      refreshConfigUI();
    });
    $("#cfg-qtype-select").addEventListener("change", (e) => {
      cfg.qtype = e.target.value;
      refreshConfigUI();
    });
    $("#cfg-timer-chk").addEventListener("change", (e) => {
      cfg.timer = e.target.checked;
    });
    $("#cfg-hide-ayah-chk").addEventListener("change", (e) => {
      cfg.hideAyah = e.target.checked;
    });

    // Presets
    $$(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => runPreset(btn.dataset.preset));
    });

    $("#start-quiz-btn").addEventListener("click", () => startQuiz());
    $("#arena-exit-btn").addEventListener("click", () => {
      if (!quiz) return;
      if (quiz.history.length > 0 && quiz.idx < quiz.questions.length) {
        finishQuiz();
      } else {
        exitToSetup();
      }
    });

    refreshConfigUI();
  }

  function runPreset(name) {
    if (name === "quick") {
      startQuizFromPool(getFilteredPool({ scope: "all", cat: "all", source: "curated", qtype: "mixed" }), 10, "mixed");
    } else if (name === "baqarah") {
      startQuizFromPool(getFilteredPool({ scope: "surah", surah: 2, cat: "all", source: "all", qtype: "mixed" }), 15, "mixed");
    } else if (name === "juz30") {
      const juz30 = new Set([30]);
      startQuizFromPool(getFilteredPool({ scope: "juz", juz: juz30, cat: "all", source: "all", qtype: "mixed" }), 15, "mixed", juz30);
    } else if (name === "fawasil") {
      startQuizFromPool(getFilteredPool({ scope: "all", cat: "ending", source: "all", qtype: "complete_verse" }), 15, "complete_verse");
    } else if (name === "mistakes") {
      const mPool = GROUPS.filter((g) => state.mistakes[g.idx]);
      if (mPool.length === 0) {
        showToast("لا توجد أخطاء مسجّلة بعد — بارك الله فيك!");
        return;
      }
      startQuizFromPool(mPool, 0, "mixed");
    }
  }

  /* ---------------------------------------------------------
     Quiz Engine & Arena
     --------------------------------------------------------- */
  let quiz = null;
  let timerId = null;

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function startQuiz() {
    const pool = getFilteredPool();
    const preferJuz = cfg.scope === "juz" ? cfg.juz : null;
    startQuizFromPool(pool, cfg.count, cfg.qtype, preferJuz);
  }

  function startQuizFromPool(pool, maxCount, qtype, preferJuz = null) {
    if (!pool || pool.length === 0) {
      showToast("لا توجد مجموعات مطابقة لاختيارك.");
      return;
    }
    const shuffled = shuffle(pool);
    const questions = [];
    for (const g of shuffled) {
      const q = generateQuestion(g, qtype, cfg.hideAyah, preferJuz);
      if (q) questions.push(q);
      if (maxCount > 0 && questions.length >= maxCount) break;
    }
    if (questions.length === 0) {
      showToast("تعذّر توليد أسئلة بهذا النمط من المجموعة المختارة.");
      return;
    }

    quiz = {
      questions,
      idx: 0,
      score: 0,
      streak: 0,
      bestStreak: 0,
      answered: false,
      selectedId: null,
      history: [],
      startedAt: Date.now(),
      timeLeft: 30,
      timed: cfg.timer,
    };

    switchView("quiz");
    $("#quiz-setup").hidden = true;
    $("#quiz-summary").hidden = true;
    $("#quiz-arena").hidden = false;
    renderCurrentQuestion();
  }

  function exitToSetup() {
    stopTimer();
    quiz = null;
    $("#quiz-arena").hidden = true;
    $("#quiz-summary").hidden = true;
    $("#quiz-setup").hidden = false;
    refreshConfigUI();
  }

  function startQuestionTimer() {
    stopTimer();
    const pill = $("#arena-timer-pill");
    if (!quiz || !quiz.timed || quiz.answered) {
      pill.hidden = true;
      return;
    }
    quiz.timeLeft = 30;
    pill.hidden = false;
    pill.classList.remove("is-low");
    $("#arena-timer-val").textContent = toArNum(quiz.timeLeft);
    timerId = setInterval(() => {
      if (!quiz || quiz.answered) {
        stopTimer();
        return;
      }
      quiz.timeLeft--;
      $("#arena-timer-val").textContent = toArNum(Math.max(0, quiz.timeLeft));
      pill.classList.toggle("is-low", quiz.timeLeft <= 8);
      if (quiz.timeLeft <= 0) {
        stopTimer();
        handleAnswer(null, true);
      }
    }, 1000);
  }

  function renderCurrentQuestion() {
    if (!quiz) return;
    const q = quiz.questions[quiz.idx];
    const group = GROUPS[q.groupIdx];
    const total = quiz.questions.length;

    $("#arena-qnum").textContent = `السؤال ${toArNum(quiz.idx + 1)} / ${toArNum(total)}`;
    $("#arena-score").textContent = toArNum(quiz.score);
    $("#arena-streak").textContent = toArNum(quiz.streak);
    const pct = ((quiz.idx + (quiz.answered ? 1 : 0)) / total) * 100;
    $("#arena-progress-fill").style.width = `${pct}%`;

    const isSaved = bookmarkSet.has(group.idx);
    const card = $("#question-card");
    card.innerHTML = `
      <div class="q-meta">
        <div class="q-badges">
          <span class="badge cat">${escapeHtml(CAT_LABELS[q.cat] || q.cat)}</span>
          <span class="badge gold">${escapeHtml(QTYPE_LABELS[q.type] || q.type)}</span>
          ${group.src === "curated" ? '<span class="badge">مشهورة للحفاظ</span>' : ""}
        </div>
        <button type="button" class="bookmark-btn ${isSaved ? "is-saved" : ""}" id="q-bookmark-btn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
          </svg>
          ${isSaved ? "محفوظة" : "حفظ للمراجعة"}
        </button>
      </div>

      <h2 class="q-prompt">${q.promptHtml}</h2>

      ${
        q.verseHtml
          ? `<div class="verse-frame">
              <p class="quran-text">${q.verseHtml}</p>
              ${q.clue ? `<div class="verse-clue">${escapeHtml(q.clue)}</div>` : ""}
            </div>`
          : ""
      }

      <div class="options-grid ${q.twoCol ? "two-col" : ""}" id="options-grid">
        ${q.options
          .map((opt, idx) => {
            const cls = ["option-btn"];
            let bodyContent = opt.isQuran
              ? escapeHtml(opt.label)
              : escapeHtml(opt.label);
            let revealSub = "";
            if (quiz.answered) {
              if (opt.correct) {
                cls.push("is-correct");
                if (opt.diffHtml) bodyContent = opt.diffHtml;
              } else if (opt.id === quiz.selectedId) {
                cls.push("is-wrong");
                if (opt.diffHtml) bodyContent = opt.diffHtml;
              } else {
                cls.push("is-dimmed");
                if (opt.diffHtml) bodyContent = opt.diffHtml;
              }
              if (opt.revealRef) {
                revealSub = `<span class="option-surah-reveal">${escapeHtml(opt.revealRef)}</span>`;
              }
            }
            return `
              <button
                type="button"
                class="${cls.join(" ")}"
                data-opt-id="${escapeHtml(opt.id)}"
                ${quiz.answered ? "disabled" : ""}
              >
                <span class="option-key">${toArNum(idx + 1)}</span>
                <span class="option-body ${opt.isQuran ? "is-quran" : ""}">
                  ${bodyContent}
                  ${revealSub}
                </span>
              </button>
            `;
          })
          .join("")}
      </div>

      <div id="feedback-container"></div>
    `;

    // Bookmark handler
    $("#q-bookmark-btn").addEventListener("click", () => toggleBookmark(group.idx));

    if (!quiz.answered) {
      $$(".option-btn", card).forEach((btn) => {
        btn.addEventListener("click", () => handleAnswer(btn.dataset.optId, false));
      });
      startQuestionTimer();
    } else {
      renderFeedback(q, group);
    }
  }

  function handleAnswer(selectedId, timedOut) {
    if (!quiz || quiz.answered) return;
    stopTimer();
    quiz.answered = true;
    quiz.selectedId = selectedId;

    const q = quiz.questions[quiz.idx];
    const group = GROUPS[q.groupIdx];
    const chosen = q.options.find((o) => o.id === selectedId);
    const isCorrect = !timedOut && !!chosen?.correct;

    if (isCorrect) {
      quiz.score++;
      quiz.streak++;
      if (quiz.streak > quiz.bestStreak) quiz.bestStreak = quiz.streak;
      if (quiz.streak > state.stats.bestStreak) state.stats.bestStreak = quiz.streak;
      // Clear from mistake bank once mastered!
      if (state.mistakes[group.idx]) {
        delete state.mistakes[group.idx];
      }
    } else {
      quiz.streak = 0;
      state.mistakes[group.idx] = (state.mistakes[group.idx] || 0) + 1;
    }

    // Update persistent stats
    state.stats.total++;
    if (isCorrect) state.stats.correct++;
    const catEntry = state.stats.byCat[q.cat] || [0, 0];
    catEntry[0]++;
    if (isCorrect) catEntry[1]++;
    state.stats.byCat[q.cat] = catEntry;

    for (const j of group.juz) {
      const je = state.stats.byJuz[String(j)] || [0, 0];
      je[0]++;
      if (isCorrect) je[1]++;
      state.stats.byJuz[String(j)] = je;
    }

    saveState();
    updateBadges();

    quiz.history.push({ q, isCorrect, timedOut, chosenId: selectedId });
    renderCurrentQuestion();
  }

  function renderFeedback(q, group) {
    const rec = quiz.history[quiz.history.length - 1];
    const isLast = quiz.idx === quiz.questions.length - 1;
    const verdictHtml = rec.isCorrect
      ? `<div class="verdict ok">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
          إجابة صحيحة — بارك الله في حفظك وثبّته!
        </div>`
      : `<div class="verdict bad">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          ${rec.timedOut ? "انتهى الوقت!" : "إجابة غير صحيحة"} — أُضيفت المجموعة إلى دفتر أخطائك للمراجعة.
        </div>`;

    const targetKey = q.targetSeq.join(",");
    const compareHtml = group.refs
      .map((seq) => {
        const isTarget = seq.join(",") === targetKey;
        const others = group.refs.filter((r) => r !== seq);
        const first = parseRef(seq[0]);
        const nextKey = `${first.s}:${parseRef(seq[seq.length - 1]).a + 1}`;
        const showCtx = group.ctx && rawAyahs[nextKey];
        return `
          <div class="compare-item ${isTarget ? "is-target" : ""}">
            <div class="compare-ref">
              <span>${escapeHtml(formatRefLabel(seq, false))}${isTarget ? " • الموضع المطلوب" : ""}</span>
              <span class="meta-sub">الجزء ${toArNum(getAyahJuz(seq[0]))} • صفحة ${toArNum(getAyahPage(seq[0]))}</span>
            </div>
            <p class="quran-text compact">${renderHighlightedSeq(seq, others, true)}</p>
            ${
              showCtx
                ? `<div class="ctx-next">الآية التالية للسياق: <span class="quran-text compact">${escapeHtml(getAyahText(nextKey))} <span class="ayah-end">﴿${toArNum(parseRef(nextKey).a)}﴾</span></span></div>`
                : ""
            }
          </div>
        `;
      })
      .join("");

    const box = $("#feedback-container");
    box.innerHTML = `
      <div class="feedback-panel">
        ${verdictHtml}
        ${group.tip ? `<div class="tip-box"><strong>تنبيه وضابط:</strong> ${escapeHtml(group.tip)}</div>` : ""}
        <h3 class="compare-title">مقارنة جميع المواضع المتشابهة (${formatMawdi(group.refs.length)}) — موضع الاختلاف مظلّل بالذهبي:</h3>
        <div class="compare-list">${compareHtml}</div>
        <div class="feedback-actions">
          <span class="kbd-hint">اختصار: <span class="kbd">Enter</span> للسؤال التالي • <span class="kbd">B</span> للحفظ</span>
          <button type="button" class="btn-primary" id="next-q-btn">
            ${isLast ? "عرض النتيجة النهائية" : "السؤال التالي"}
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
              <line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" />
            </svg>
          </button>
        </div>
      </div>
    `;

    $("#next-q-btn").addEventListener("click", advanceQuiz);
  }

  function advanceQuiz() {
    if (!quiz) return;
    if (quiz.idx < quiz.questions.length - 1) {
      quiz.idx++;
      quiz.answered = false;
      quiz.selectedId = null;
      renderCurrentQuestion();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      finishQuiz();
    }
  }

  function finishQuiz() {
    stopTimer();
    const answeredCount = quiz.history.length;
    const correctCount = quiz.history.filter((h) => h.isCorrect).length;
    const wrongGroups = quiz.history
      .filter((h) => !h.isCorrect)
      .map((h) => GROUPS[h.q.groupIdx]);
    const pct = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
    const elapsedSec = Math.max(1, Math.round((Date.now() - quiz.startedAt) / 1000));
    const mins = Math.floor(elapsedSec / 60);
    const secs = elapsedSec % 60;
    const timeStr = mins > 0 ? `${toArNum(mins)} د ${toArNum(secs)} ث` : `${toArNum(secs)} ث`;

    const circ = 2 * Math.PI * 56;
    const offset = circ - (pct / 100) * circ;
    const grade =
      pct >= 90
        ? "إتقان متميّز — ما شاء الله!"
        : pct >= 75
        ? "أداء ممتاز — بارك الله فيك!"
        : pct >= 55
        ? "مستوى جيّد — واصل المراجعة"
        : "بداية مباركة — راجع الأخطاء وثبّتها";

    const reviewItems = quiz.history
      .map((h, i) => {
        const g = GROUPS[h.q.groupIdx];
        return `
          <div class="compare-item ${h.isCorrect ? "is-target" : ""}">
            <div class="compare-ref">
              <span>${h.isCorrect ? "✓" : "✗"} سؤال ${toArNum(i + 1)}: ${escapeHtml(formatRefLabel(h.q.targetSeq, false))}</span>
              <span class="meta-sub">${escapeHtml(CAT_LABELS[g.cat] || g.cat)}</span>
            </div>
            <p class="quran-text compact">${renderHighlightedSeq(h.q.targetSeq, g.refs.filter((r) => r.join(",") !== h.q.targetSeq.join(",")), true)}</p>
          </div>
        `;
      })
      .join("");

    $("#quiz-arena").hidden = true;
    const sumEl = $("#quiz-summary");
    sumEl.hidden = false;
    sumEl.innerHTML = `
      <div class="summary-hero">
        <div class="score-ring-wrap">
          <svg width="132" height="132" viewBox="0 0 132 132">
            <circle cx="66" cy="66" r="56" stroke="var(--surface-muted)" stroke-width="10" fill="none" />
            <circle
              cx="66" cy="66" r="56"
              stroke="${pct >= 75 ? "var(--ok)" : pct >= 50 ? "var(--gold)" : "var(--bad)"}"
              stroke-width="10"
              stroke-linecap="round"
              stroke-dasharray="${circ}"
              stroke-dashoffset="${offset}"
              fill="none"
            />
          </svg>
          <div class="score-ring-text">
            <span class="score-ring-num">${toArNum(pct)}٪</span>
            <span class="score-ring-lbl">نسبة الإتقان</span>
          </div>
        </div>
        <h2>${grade}</h2>
        <p style="margin:0;color:var(--ink-secondary)">أنهيت الاختبار بنجاح وتُحفظ نتيجتك في خريطة الأجزاء الثلاثين.</p>
      </div>

      <div class="summary-stats">
        <div class="stat-tile"><span class="val">${toArNum(correctCount)} / ${toArNum(answeredCount)}</span><span class="lbl">الإجابات الصحيحة</span></div>
        <div class="stat-tile"><span class="val">${toArNum(wrongGroups.length)}</span><span class="lbl">تحتاج مراجعة</span></div>
        <div class="stat-tile"><span class="val">${toArNum(quiz.bestStreak)}</span><span class="lbl">أطول تتابع صحيح</span></div>
        <div class="stat-tile"><span class="val">${timeStr}</span><span class="lbl">الزمن المستغرق</span></div>
      </div>

      <div class="summary-actions">
        ${
          wrongGroups.length > 0
            ? `<button type="button" class="btn-primary" id="retry-wrong-btn">أعد اختبار الأخطاء فقط (${toArNum(wrongGroups.length)})</button>`
            : ""
        }
        <button type="button" class="btn-secondary" id="new-quiz-btn">اختبار جديد</button>
        <button type="button" class="btn-ghost" id="summary-stats-btn">عرض خريطة الإتقان</button>
      </div>

      <h3 class="compare-title">ملخص الأسئلة (${toArNum(answeredCount)}):</h3>
      <div class="summary-review-list">${reviewItems}</div>
    `;

    const uniqueWrong = Array.from(new Map(wrongGroups.map((g) => [g.idx, g])).values());
    if (uniqueWrong.length > 0 && $("#retry-wrong-btn")) {
      $("#retry-wrong-btn").addEventListener("click", () => {
        startQuizFromPool(uniqueWrong, 0, "mixed");
      });
    }
    $("#new-quiz-btn").addEventListener("click", exitToSetup);
    $("#summary-stats-btn").addEventListener("click", () => switchView("stats"));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------------------------------------------------------
     Bookmarks
     --------------------------------------------------------- */
  function toggleBookmark(groupIdx) {
    if (bookmarkSet.has(groupIdx)) {
      bookmarkSet.delete(groupIdx);
      showToast("أُزيلت من المحفوظات.");
    } else {
      bookmarkSet.add(groupIdx);
      showToast("حُفظت في دفتر المراجعة.");
    }
    state.bookmarks = Array.from(bookmarkSet);
    saveState();
    updateBadges();
    const qBtn = $("#q-bookmark-btn");
    if (qBtn && quiz && quiz.questions[quiz.idx].groupIdx === groupIdx) {
      const saved = bookmarkSet.has(groupIdx);
      qBtn.classList.toggle("is-saved", saved);
      qBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="${saved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg> ${saved ? "محفوظة" : "حفظ للمراجعة"}`;
    }
  }

  /* ---------------------------------------------------------
     Shared Group Card Renderer (Encyclopedia & Review)
     --------------------------------------------------------- */
  function renderGroupCard(group, extraBadge = "") {
    const saved = bookmarkSet.has(group.idx);
    const items = group.refs
      .map((seq) => {
        const others = group.refs.filter((r) => r !== seq);
        return `
          <div class="compare-item">
            <div class="compare-ref">
              <span>${escapeHtml(formatRefLabel(seq, false))}</span>
              <span class="meta-sub">الجزء ${toArNum(getAyahJuz(seq[0]))} • ص ${toArNum(getAyahPage(seq[0]))}</span>
            </div>
            <p class="quran-text compact">${renderHighlightedSeq(seq, others, true)}</p>
          </div>
        `;
      })
      .join("");

    return `
      <article class="ency-card" data-group-idx="${group.idx}">
        <div class="ency-card-head">
          <div class="q-badges">
            <span class="badge cat">${escapeHtml(CAT_LABELS[group.cat] || group.cat)}</span>
            <span class="badge">${formatMawdi(group.refs.length)}</span>
            ${group.src === "curated" ? '<span class="badge gold">مشهورة للحفاظ</span>' : ""}
            ${extraBadge}
          </div>
          <div class="ency-card-actions">
            <button type="button" class="ency-quiz-btn" data-gidx="${group.idx}">اختبرني فيها</button>
            <button type="button" class="bookmark-btn ency-bm-btn ${saved ? "is-saved" : ""}" data-gidx="${group.idx}">
              ${saved ? "محفوظة" : "حفظ"}
            </button>
          </div>
        </div>
        ${group.tip ? `<div class="tip-box"><strong>ضابط:</strong> ${escapeHtml(group.tip)}</div>` : ""}
        <div class="compare-list">${items}</div>
      </article>
    `;
  }

  function wireGroupCards(container, afterBookmarkChange) {
    $$(".ency-quiz-btn", container).forEach((btn) => {
      btn.addEventListener("click", () => {
        const g = GROUPS[Number(btn.dataset.gidx)];
        if (g) startQuizFromPool([g], 1, "mixed");
      });
    });
    $$(".ency-bm-btn", container).forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.gidx);
        toggleBookmark(idx);
        const saved = bookmarkSet.has(idx);
        btn.classList.toggle("is-saved", saved);
        btn.textContent = saved ? "محفوظة" : "حفظ";
        if (afterBookmarkChange) afterBookmarkChange();
      });
    });
  }

  /* ---------------------------------------------------------
     Encyclopedia View
     --------------------------------------------------------- */
  let encyShown = 25;
  let encyFiltered = [];

  function renderEncyclopedia(append = false) {
    if (!append) {
      encyShown = 25;
      const q = normAr($("#ency-search").value);
      const jFilter = $("#ency-juz-filter").value;
      const sFilter = $("#ency-surah-filter").value;
      const cFilter = $("#ency-cat-filter").value;
      const srcFilter = $("#ency-src-filter").value;

      encyFiltered = GROUPS.filter((g) => {
        if (srcFilter === "curated" && g.src !== "curated") return false;
        if (cFilter !== "all" && g.cat !== cFilter) return false;
        if (jFilter !== "all" && !g.juz.includes(Number(jFilter))) return false;
        if (sFilter !== "all" && !g.surahs.includes(Number(sFilter))) return false;
        if (q && !g.searchText.includes(q)) return false;
        return true;
      });
    }

    const total = encyFiltered.length;
    $("#ency-results-count").textContent =
      total === 0
        ? "لا توجد نتائج مطابقة لبحثك."
        : `عرض ${toArNumFmt(Math.min(encyShown, total))} من أصل ${toArNumFmt(total)} مجموعة متشابهة`;

    const listEl = $("#ency-list");
    if (total === 0) {
      listEl.innerHTML = `<div class="empty-state"><h3>لا توجد نتائج مطابقة</h3><p>جرّب البحث بكلمات أقل أو مسح بعض الفلاتر.</p></div>`;
      $("#ency-load-more-btn").hidden = true;
      return;
    }

    const slice = encyFiltered.slice(0, encyShown);
    listEl.innerHTML = slice.map((g) => renderGroupCard(g)).join("");
    wireGroupCards(listEl);

    const moreBtn = $("#ency-load-more-btn");
    moreBtn.hidden = encyShown >= total;
    moreBtn.textContent = `عرض المزيد (${toArNumFmt(total - encyShown)} متبقية)`;
  }

  /* ---------------------------------------------------------
     Review View (Mistakes & Bookmarks)
     --------------------------------------------------------- */
  let reviewTab = "mistakes";

  function renderReview() {
    updateBadges();
    const listEl = $("#review-list");
    const barEl = $("#review-actions-bar");

    if (reviewTab === "mistakes") {
      const idxs = Object.keys(state.mistakes).map(Number);
      const groups = idxs.map((i) => GROUPS[i]).filter(Boolean);
      if (groups.length === 0) {
        barEl.innerHTML = "";
        listEl.innerHTML = `
          <div class="empty-state">
            <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
            <h3>سجل الأخطاء فارغ!</h3>
            <p>أحسنت — كل إجابة خاطئة في الاختبارات ستُحفظ هنا تلقائياً لتتمكن من إعادتها حتى تُتقنها.</p>
            <button type="button" class="btn-primary" id="empty-start-quiz">ابدأ اختباراً الآن</button>
          </div>
        `;
        $("#empty-start-quiz").addEventListener("click", () => switchView("quiz"));
        return;
      }

      barEl.innerHTML = `
        <span>لديك <strong>${toArNum(groups.length)}</strong> مجموعة تحتاج مراجعة.</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn-primary" style="padding:8px 16px;font-size:0.88rem" id="rev-quiz-mistakes">اختبار جميع الأخطاء</button>
          <button type="button" class="btn-danger-soft" id="rev-clear-mistakes">مسح السجل</button>
        </div>
      `;
      $("#rev-quiz-mistakes").addEventListener("click", () => startQuizFromPool(groups, 0, "mixed"));
      $("#rev-clear-mistakes").addEventListener("click", () => {
        state.mistakes = {};
        saveState();
        updateBadges();
        renderReview();
        showToast("تم مسح سجل الأخطاء.");
      });

      listEl.innerHTML = groups
        .map((g) =>
          renderGroupCard(
            g,
            `<span class="badge" style="background:var(--bad-bg);color:var(--bad);border-color:var(--bad-border)">أخطأت ${toArNum(state.mistakes[g.idx])} مرة</span>`
          )
        )
        .join("");
      wireGroupCards(listEl);
    } else {
      const groups = state.bookmarks.map((i) => GROUPS[i]).filter(Boolean);
      if (groups.length === 0) {
        barEl.innerHTML = "";
        listEl.innerHTML = `
          <div class="empty-state">
            <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
            <h3>لا توجد محفوظات بعد</h3>
            <p>اضغط على زر «حفظ للمراجعة» أثناء الاختبار أو في الموسوعة لحفظ المواضع الدقيقة التي تريد تكرارها.</p>
            <button type="button" class="btn-secondary" id="empty-open-ency">تصفّح الموسوعة</button>
          </div>
        `;
        $("#empty-open-ency").addEventListener("click", () => switchView("encyclopedia"));
        return;
      }

      barEl.innerHTML = `
        <span>لديك <strong>${toArNum(groups.length)}</strong> مجموعة محفوظة.</span>
        <button type="button" class="btn-primary" style="padding:8px 16px;font-size:0.88rem" id="rev-quiz-bookmarks">اختبار المحفوظات</button>
      `;
      $("#rev-quiz-bookmarks").addEventListener("click", () => startQuizFromPool(groups, 0, "mixed"));
      listEl.innerHTML = groups.map((g) => renderGroupCard(g)).join("");
      wireGroupCards(listEl, () => renderReview());
    }
  }

  /* ---------------------------------------------------------
     Stats & 30-Juz Mastery Map
     --------------------------------------------------------- */
  function renderStats() {
    const st = state.stats;
    const acc = st.total > 0 ? Math.round((st.correct / st.total) * 100) : 0;

    $("#stats-overview").innerHTML = `
      <div class="stat-tile"><span class="val">${toArNumFmt(st.total)}</span><span class="lbl">إجمالي الأسئلة المجاب عنها</span></div>
      <div class="stat-tile"><span class="val">${toArNum(acc)}٪</span><span class="lbl">نسبة الدقة العامة</span></div>
      <div class="stat-tile"><span class="val">${toArNum(st.bestStreak)}</span><span class="lbl">أطول سلسلة صحيحة</span></div>
      <div class="stat-tile"><span class="val">${toArNum(Object.keys(state.mistakes).length)}</span><span class="lbl">أخطاء تنتظر المراجعة</span></div>
    `;

    const juzMap = $("#stats-juz-map");
    let mapHtml = "";
    for (let j = 1; j <= 30; j++) {
      const entry = st.byJuz[String(j)];
      let cls = "juz-tile";
      let accText = "لم يُختبر";
      if (entry && entry[0] > 0) {
        const jAcc = Math.round((entry[1] / entry[0]) * 100);
        accText = `${toArNum(jAcc)}٪`;
        cls += jAcc >= 80 ? " lvl-high" : jAcc >= 50 ? " lvl-mid" : " lvl-low";
      }
      mapHtml += `
        <button type="button" class="${cls}" data-juz="${j}" title="ابدأ اختباراً في الجزء ${toArNum(j)}">
          <span class="j-num">جزء ${toArNum(j)}</span>
          <span class="j-cnt">${toArNum(GROUPS_BY_JUZ_COUNT[j])} متشابهة</span>
          <span class="j-acc">${accText}</span>
        </button>
      `;
    }
    juzMap.innerHTML = mapHtml;
    $$(".juz-tile", juzMap).forEach((tile) => {
      tile.addEventListener("click", () => {
        const j = Number(tile.dataset.juz);
        const pool = GROUPS.filter((g) => g.juz.includes(j));
        startQuizFromPool(pool, 15, "mixed", new Set([j]));
      });
    });

    const catBars = $("#stats-cat-bars");
    catBars.innerHTML = Object.keys(CAT_LABELS)
      .map((cat) => {
        const e = st.byCat[cat] || [0, 0];
        const pct = e[0] > 0 ? Math.round((e[1] / e[0]) * 100) : 0;
        return `
          <div class="cat-bar-row">
            <span class="cat-bar-label">${escapeHtml(CAT_LABELS[cat])}</span>
            <div class="cat-bar-track"><div class="cat-bar-fill" style="width:${pct}%"></div></div>
            <span class="cat-bar-val">${e[0] > 0 ? `${toArNum(pct)}٪ (${toArNum(e[0])})` : "—"}</span>
          </div>
        `;
      })
      .join("");
  }

  /* ---------------------------------------------------------
     Wire Global Events & Init
     --------------------------------------------------------- */
  function init() {
    applyTheme(state.theme);
    document.body.setAttribute("data-script", state.script);
    $("#script-toggle-label").textContent = state.script === "uthmani" ? "عثماني" : "إملائي";
    updateBadges();
    initConfigurator();

    // Navigation
    $("#brand-home-btn").addEventListener("click", () => {
      exitToSetup();
      switchView("quiz");
    });
    $$(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    // Header toggles
    $("#theme-toggle-btn").addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });
    $("#script-toggle-btn").addEventListener("click", () => {
      applyScript(state.script === "uthmani" ? "simple" : "uthmani");
      showToast(state.script === "uthmani" ? "تم التحويل إلى الرسم العثماني" : "تم التحويل إلى الرسم الإملائي");
    });

    // Encyclopedia filters
    let searchDeb = null;
    $("#ency-search").addEventListener("input", () => {
      clearTimeout(searchDeb);
      searchDeb = setTimeout(() => renderEncyclopedia(false), 120);
    });
    ["#ency-juz-filter", "#ency-surah-filter", "#ency-cat-filter", "#ency-src-filter"].forEach(
      (sel) => $(sel).addEventListener("change", () => renderEncyclopedia(false))
    );
    $("#ency-reset-btn").addEventListener("click", () => {
      $("#ency-search").value = "";
      $("#ency-juz-filter").value = "all";
      $("#ency-surah-filter").value = "all";
      $("#ency-cat-filter").value = "all";
      $("#ency-src-filter").value = "all";
      renderEncyclopedia(false);
    });
    $("#ency-load-more-btn").addEventListener("click", () => {
      encyShown += 25;
      renderEncyclopedia(true);
    });

    // Review subtabs
    $$(".subtab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        reviewTab = btn.dataset.subtab;
        $$(".subtab-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
        renderReview();
      });
    });

    // Stats reset
    $("#stats-reset-btn").addEventListener("click", () => {
      state.stats = { total: 0, correct: 0, bestStreak: 0, byJuz: {}, byCat: {} };
      saveState();
      renderStats();
      showToast("تمت إعادة ضبط الإحصاءات.");
    });

    // Keyboard shortcuts in active quiz arena
    document.addEventListener("keydown", (e) => {
      if (!quiz || $("#quiz-arena").hidden) return;
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
      if (["1", "2", "3", "4"].includes(e.key) && !quiz.answered) {
        const idx = Number(e.key) - 1;
        const opt = quiz.questions[quiz.idx].options[idx];
        if (opt) handleAnswer(opt.id, false);
      } else if ((e.key === "Enter" || e.key === " ") && quiz.answered) {
        e.preventDefault();
        advanceQuiz();
      } else if (e.key.toLowerCase() === "b") {
        toggleBookmark(quiz.questions[quiz.idx].groupIdx);
      }
    });
  }

  init();
})();
