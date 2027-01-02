const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const acorn = require("acorn");
const { IDBFactory } = require("fake-indexeddb");

const html = fs.readFileSync("index.html", "utf8");
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
const required = new Set(["mergeHorseMemos", "loadArray", "loadObject", "writeAppStorage", "writeAppStorageWithEmptyIntent", "isEmptyAppStorageValue", "readAppStorage", "initializeStorage", "handleStorageInitializationFailure", "persistAndWait", "persistBatch", "runStorageMutation", "runReadyStorageMutation", "deleteHorse", "deleteHorseUnlocked", "restoreBackup", "restoreBackupUnlocked", "importPastPerformanceBulk", "importPastPerformanceBulkUnlocked", "overwritePastPerformanceBulk", "overwritePastPerformanceBulkUnlocked", "savePrediction", "savePredictionUnlocked", "saveResult", "saveResultUnlocked", "deletePastPerformance", "deletePastPerformanceUnlocked", "deleteRaceRecord", "deleteRaceRecordUnlocked", "deleteSelectedPastPerformances", "deleteSelectedPastPerformancesUnlocked", "deleteSelectedRaceRecords", "deleteSelectedRaceRecordsUnlocked", "savePastPerformanceEdit", "savePastPerformanceEditUnlocked", "extractJraConditionText", "jraClipboardHtmlToText", "parseJraHorseName", "normalizeJraSexAge", "stripJraHorseMark", "parseJraStandardResultTextToTsv", "parseSingleJraPrintPageToTsv", "parseJraPrintPageToTsv", "handleJraRichPaste", "extractJraPedigreeFromBlock", "entryCardRows", "registerEntryCard", "registerEntryCardUnlocked", "clearHorses", "clearHorsesUnlocked", "updateAppStorageSaveStatus", "beginAppStorageWrite", "finishAppStorageWrite", "storageDiagnosticValueInfo", "collectStorageDiagnostics", "isAppStorageSafeForBackup", "getStorageQuotaPercent", "getStorageQuotaWarning", "runIsolatedStorageSelfTest", "runProductionStorageSelfTest", "runNormalSaveRoundTripTest", "racePastRowsForRecord", "normalizeRaceDate", "sameRaceRecordIdentity", "summarizeDistanceChange", "normalizeJockeyComparisonName", "summarizeJockeySurface", "classifyJockeyChange"]);
const declarations = new Map();

for (const script of scripts) {
  let ast;
  try { ast = acorn.parse(script, { ecmaVersion: "latest", sourceType: "script" }); }
  catch { continue; }
  for (const node of ast.body) {
    if (node.type === "FunctionDeclaration" && required.has(node.id?.name)) {
      declarations.set(node.id.name, script.slice(node.start, node.end));
    }
  }
}
for (const name of required) {
  if (!declarations.has(name)) throw new Error("Could not locate production function: " + name);
}


test("backup memo merge preserves non-empty local values and fills blank local entries", () => {
  const h = vm.createContext({ Object, String });
  vm.runInContext(declarations.get("mergeHorseMemos"), h);
  const merged = h.mergeHorseMemos(
    { "Local blank": "from backup", "Local missing": "backup only", "Both blank": "backup text" },
    { "Local blank": "   ", "Local non-empty": "keep this", "Both blank": "" }
  );
  assert.deepEqual(JSON.parse(JSON.stringify(merged)), {
    "Local blank": "from backup",
    "Local missing": "backup only",
    "Both blank": "backup text",
    "Local non-empty": "keep this"
  });
});

test("rich JRA clipboard paste prefers HTML and preserves table rows and columns", () => {
  const parsed = { body: { innerText: "2歳\n未勝利\t［指定］\n馬齢\nコース：1,200メートル" }, querySelectorAll() { return []; } };
  const h = vm.createContext({
    String,
    DOMParser: class { parseFromString() { return parsed; } },
    Event: class { constructor(type, options) { this.type = type; this.options = options; } }
  });
  vm.runInContext(declarations.get("jraClipboardHtmlToText"), h);
  vm.runInContext(declarations.get("handleJraRichPaste"), h);
  assert.equal(h.jraClipboardHtmlToText("<table><tr><td>fixture</td></tr></table>"), "2歳\n未勝利\t［指定］\n馬齢\nコース：1,200メートル");

  let prevented = false;
  let dispatched = null;
  const target = {
    value: "before-after",
    selectionStart: 7,
    selectionEnd: 12,
    setRangeText(value, start, end) { this.value = this.value.slice(0, start) + value + this.value.slice(end); },
    dispatchEvent(event) { dispatched = event; }
  };
  const handled = h.handleJraRichPaste({
    target,
    clipboardData: { getData(type) { return type === "text/html" ? "<table>fixture</table>" : "plain"; } },
    preventDefault() { prevented = true; }
  });
  assert.equal(handled, true);
  assert.equal(prevented, true);
  assert.equal(target.value, "before-2歳\n未勝利\t［指定］\n馬齢\nコース：1,200メートル");
  assert.equal(dispatched.type, "input");

  const textNode = value => ({ nodeType: 3, nodeValue: value });
  const element = (tagName, ...childNodes) => ({ nodeType: 1, tagName, childNodes });
  const tableBody = element("TBODY",
    element("TR", element("TH", textNode("着順")), element("TH", textNode("馬名"))),
    element("TR", element("TD", textNode("1")), element("TD", textNode("馬A"))),
    element("TR", element("TD", textNode("2")), element("TD", textNode("馬B")))
  );
  const tableParsed = { body: element("BODY", element("TABLE", tableBody)), querySelectorAll() { return []; } };
  const tableHarness = vm.createContext({ String, Array, DOMParser: class { parseFromString() { return tableParsed; } } });
  vm.runInContext(declarations.get("jraClipboardHtmlToText"), tableHarness);
  assert.equal(tableHarness.jraClipboardHtmlToText("<table>fixture</table>"), "着順\t馬名\n1\t馬A\n2\t馬B");
});

test("JRA result clipboard paste prefers plain text over rich HTML", () => {
  const h = vm.createContext({
    String,
    DOMParser: class { parseFromString() { return { body: { innerText: "HTML converted result" }, querySelectorAll() {} }; } }
  });
  vm.runInContext(declarations.get("jraClipboardHtmlToText"), h);
  vm.runInContext(declarations.get("handleJraRichPaste"), h);
  const plain = "2026年12月26日（土曜） 5回中山7日\nレース結果 1レース\nコース：1,200メートル（ダート・右）\n1 枠1白 1 テストホース 牡3 56.0 騎手名 1:12.1";
  const target = { value: "", selectionStart: 0, selectionEnd: 0, setRangeText(value) { this.value = value; } };
  let prevented = false;
  const handled = h.handleJraRichPaste({
    target,
    clipboardData: { getData(type) { return type === "text/html" ? "<table>rich</table>" : type === "text/plain" ? plain : ""; } },
    preventDefault() { prevented = true; }
  });
  assert.equal(handled, true);
  assert.equal(prevented, true);
  assert.equal(target.value, plain);
});

test("JRA entry clipboard paste prefers structured plain text over flattened HTML", () => {
  const plain = [
    "2026年12月27日（日曜） 5回中山8日",
    "発走時刻：15時40分",
    "11レース",
    "第71回有馬記念GⅠ",
    "3歳以上 オープン （国際）（指定） 定量 コース：2,500メートル（芝・右）",
    "枠1白\t1",
    "クロワデュノール",
    "父：キタサンブラック",
    "母：ライジングクロス",
    "(母の父：Cape Cross)",
    "牡4/青鹿",
    "58.0kg",
    "C.デムーロ",
    "枠1白\t2",
    "ダノンデサイル",
    "父：エピファネイア",
    "母：トップデサイル",
    "(母の父：Congrats)",
    "牡5/栗",
    "58.0kg",
    "戸崎 圭太"
  ].join("\n");
  const h = vm.createContext({ String, DOMParser: class { parseFromString() { return { body: { innerText: "flattened HTML row" }, querySelectorAll() {} }; } } });
  vm.runInContext(declarations.get("jraClipboardHtmlToText"), h);
  vm.runInContext(declarations.get("handleJraRichPaste"), h);
  const target = { value: "", selectionStart: 0, selectionEnd: 0, setRangeText(value) { this.value = value; } };
  let prevented = false;
  assert.equal(h.handleJraRichPaste({
    target,
    clipboardData: { getData(type) { return type === "text/plain" ? plain : type === "text/html" ? "<table>flattened</table>" : ""; } },
    preventDefault() { prevented = true; }
  }), true);
  assert.equal(prevented, true);
  assert.equal(target.value, plain);
  h.document = { getElementById(id) { return id === "entryCardText" ? { value: plain } : null; } };
  vm.runInContext(declarations.get("extractJraPedigreeFromBlock"), h);
  vm.runInContext(declarations.get("normalizeJraSexAge"), h);
  vm.runInContext(declarations.get("parseJraHorseName"), h);
  vm.runInContext(declarations.get("entryCardRows"), h);
  const result = h.entryCardRows();
  assert.equal(result.error, undefined);
  assert.equal(result.entries.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(result.entries.map(x => [x.name, x.sire, x.dam, x.damsire]))), [
    ["クロワデュノール", "キタサンブラック", "ライジングクロス", "Cape Cross"],
    ["ダノンデサイル", "エピファネイア", "トップデサイル", "Congrats"]
  ]);
});

test("JRA 16-horse vertical entry paste takes priority over table header detection", () => {
  const horses = [
    [1, "クロワデュノール", "キタサンブラック", "ライジングクロス", "Cape Cross"],
    [2, "ダノンデサイル", "エピファネイア", "トップデサイル", "Congrats"],
    [3, "エコロディノス", "キタサンブラック", "ミスティックリップス", "Generous"],
    [4, "アドマイヤテラ", "レイデオロ", "アドマイヤミヤビ", "ハーツクライ"],
    [5, "ファミリータイム", "リアルスティール", "プリオバーン", "Galileo"],
    [6, "ヴェルテンベルク", "キタサンブラック", "マルカアイチャン", "フレンチデピュティ"],
    [7, "コスモキュランダ", "アルアイン", "サザンスピード", "Southern Image"],
    [8, "メイショウタバル", "ゴールドシップ", "メイショウツバクロ", "フレンチデピュティ"],
    [9, "スティンガーグラス", "キズナ", "ライフフォーセール", "Not For Sale"],
    [10, "マスカレードボール", "ドゥラメンテ", "マスクオフ", "ディープインパクト"],
    [11, "レガレイラ", "スワーヴリチャード", "ロカ", "ハービンジャー"],
    [12, "ヘデントール", "ルーラーシップ", "コルコバード", "ステイゴールド"],
    [13, "ロブチェン", "ワールドプレミア", "ソングライティング", "Giant's Causeway"],
    [14, "ジュウリョクピエロ", "オルフェーヴル", "ハッピーヴァリュー", "ゼンノロブロイ"],
    [15, "バステール", "キタサンブラック", "マンビア", "Aldebaran"],
    [16, "ゴリアット", "Adlerflug", "Gouache", "Shamardal"]
  ];
  const lines = [
    "2026年12月27日（日曜） 5回中山8日",
    "発走時刻：15時40分",
    "11レース",
    "第71回有馬記念GⅠ",
    "枠\t馬番\t馬名\t性齢\t斤量\t騎手"
  ];
  for (const [number, name, sire, dam, damsire] of horses) {
    const frame = Math.ceil(number / 2);
    lines.push("枠" + frame + "白\t" + number);
    if (number === 2 || number === 7) lines.push("ブリンカー着用");
    lines.push(name, "父：" + sire, "母：" + dam, "(母の父：" + damsire + ")", "牡4/青鹿", "58.0kg", "騎手名");
  }
  const source = lines.join("\n");
  const h = vm.createContext({ String, Array, Number, RegExp, Math });
  h.document = { getElementById(id) { return id === "entryCardText" ? { value: source } : null; } };
  vm.runInContext(declarations.get("extractJraPedigreeFromBlock"), h);
  vm.runInContext(declarations.get("normalizeJraSexAge"), h);
  vm.runInContext(declarations.get("parseJraHorseName"), h);
  vm.runInContext(declarations.get("entryCardRows"), h);

  const result = h.entryCardRows();
  assert.equal(result.error, undefined);
  assert.equal(result.entries.length, 16);
  assert.deepEqual(JSON.parse(JSON.stringify(result.entries.map(x => x.horseNumber))), horses.map(x => x[0]));
  assert.deepEqual(JSON.parse(JSON.stringify(result.entries.map(x => [x.name, x.sire, x.dam, x.damsire]))),
    horses.map(([number, name, sire, dam, damsire]) => [name, sire, dam, damsire]));
});

test("plain-text clipboard paste remains available when HTML is absent", () => {
  const h = vm.createContext({ String });
  vm.runInContext(declarations.get("handleJraRichPaste"), h);
  let prevented = false;
  const handled = h.handleJraRichPaste({
    target: { value: "existing" },
    clipboardData: { getData(type) { return type === "text/html" ? "" : "plain"; } },
    preventDefault() { prevented = true; }
  });
  assert.equal(handled, false);
  assert.equal(prevented, false);
});

test("JRA condition extraction preserves all condition lines through weight rule", () => {
  const h = vm.createContext({ String });
  vm.runInContext(declarations.get("extractJraConditionText"), h);
  const cases = [
    ["2歳未勝利\n2歳\n\n未勝利\n\n[指定]\n\n馬齢\n\nコース：1,200メートル（ダート・右）", "2歳 未勝利 [指定] 馬齢"],
    ["メイクデビュー中山\n2歳\n\n新馬\n\n（混合）［指定］\n\n馬齢\n\nコース：1,600メートル（芝・右 外）", "2歳 新馬 （混合）［指定］ 馬齢"],
    ["3歳以上1勝クラス\n3歳以上\n\n1勝クラス\n\n（混合）［指定］\n\n定量\n\nコース：2,200メートル（芝・右 外）", "3歳以上 1勝クラス （混合）［指定］ 定量"],
    ["第149回中山大障害\n障害3歳以上\n\nオープン\n\n（国際）\n\n定量\n\nコース：4,100メートル（芝）", "障害3歳以上 オープン （国際） 定量"],
    ["第43回ホープフルステークス\n2歳\n\nオープン\n\n（国際）牡・牝（指定）\n\n馬齢\n\nコース：2,000メートル（芝・右）", "2歳 オープン （国際）牡・牝（指定） 馬齢"],
    ["JRA公式レース結果 2026年12月26日 中山 3レース 2歳未勝利 2歳 未勝利 [指定] 馬齢 コース：1,200メートル（ダート・右） ハロンタイム", "2歳 未勝利 [指定] 馬齢"],
    ["JRA公式レース結果 2026年12月26日 中山 5レース メイクデビュー中山 2歳 新馬 （混合）［指定］ 馬齢 コース：1,600メートル（芝・右） ハロンタイム", "2歳 新馬 （混合）［指定］ 馬齢"],
    ["JRA公式レース結果 2026年12月26日 中山 7レース 3歳以上1勝クラス 3歳以上 1勝クラス （混合）［指定］ 定量 コース：2,200メートル（芝・右） ハロンタイム", "3歳以上 1勝クラス （混合）［指定］ 定量"]
  ];
  for (const [source, expected] of cases) {
    assert.equal(h.extractJraConditionText(source), expected);
  }
});


test("JRA multi-race result paste is split into individual past-performance races", () => {
  const source = [
    "2026年12月26日（土曜） 5回中山7日",
    "天候 曇",
    "ダート 重",
    "1レース",
    "2歳未勝利",
    "2歳 未勝利 牝［指定］ 馬齢 コース：1,200メートル（ダート・右）",
    "レース結果 1レース",
    "ハロンタイム 12.1 - 10.6 - 11.3 - 11.9 - 12.5 - 13.7",
    "1 枠1白 1 プリンセスロッティ 牝2 55.0 岩田 望来 1:12.1",
    "38.1 444(0) 伊藤 圭三 7",
    "2レース",
    "3歳以上1勝クラス",
    "3歳以上 1勝クラス （混合）［指定］ 定量 コース：2,200メートル（芝・右 外）",
    "レース結果 2レース",
    "ハロンタイム 12.8 - 11.7 - 12.9 - 12.6 - 12.5",
    "1 枠2黒 4 ジャグアール 牡5 58.0 菅原 明良 2:16.3",
    "36.8 456(+2) 田中 清隆 3"
  ].join("\n");
  const context = vm.createContext({
    String, Array, Number, RegExp, Math,
    parsedJraPrintRaceLapTimes: [], parsedJraPrintRaceLast4F: null, parsedJraPrintRaceLast3F: null
  });
  for (const name of ["parseJraHorseName", "stripJraHorseMark", "extractJraConditionText", "parseJraStandardResultTextToTsv", "parseSingleJraPrintPageToTsv", "parseJraPrintPageToTsv"]) {
    vm.runInContext(declarations.get(name), context);
  }
  const result = context.parseJraPrintPageToTsv(source);
  assert.ok(result, "the JRA result should be converted to a tabular import");
  const rows = result.split(/\r?\n/).map(line => line.split("\t"));
  const header = rows[0];
  const raceIndex = header.indexOf("レース番号");
  const horseIndex = header.indexOf("馬名");
  const dateIndex = header.indexOf("レース日");
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.slice(1).map(row => row[raceIndex]), ["1", "2"]);
  assert.deepEqual(rows.slice(1).map(row => row[horseIndex]), ["プリンセスロッティ", "ジャグアール"]);
  assert.deepEqual(rows.slice(1).map(row => row[dateIndex]), ["2026/12/26", "2026/12/26"]);
});

test("JRA obstacle result without a ハロンタイム line is still parsed", () => {
  const source = [
    "2026年12月26日（土曜） 5回中山7日",
    "天候 曇",
    "芝 稍重",
    "10レース",
    "第149回農林水産省賞典 中山大障害J･GⅠ",
    "障害3歳以上 オープン （国際） 定量 コース：4,100メートル（芝）",
    "レース結果 10レース",
    "着順 枠 馬番 馬名 性齢 負担重量 騎手名 タイム 着差 コーナー通過順位 平均1F 馬体重 調教師名 単勝人気",
    "1 枠7橙 8 スマイルスルー せん6 63.0 小牧 加矢太 4:55.8",
    "14.4 520(+4) 斉藤 崇史 3",
    "タイム",
    "上り 1マイル 1分 50秒 3 4F 54.9 - 3F 41.3"
  ].join("\n");
  const context = vm.createContext({
    String, Array, Number, RegExp, Math,
    parsedJraPrintRaceLapTimes: [], parsedJraPrintRaceLast4F: null, parsedJraPrintRaceLast3F: null
  });
  for (const name of ["parseJraHorseName", "stripJraHorseMark", "extractJraConditionText", "parseJraStandardResultTextToTsv", "parseSingleJraPrintPageToTsv", "parseJraPrintPageToTsv"]) {
    vm.runInContext(declarations.get(name), context);
  }
  const result = context.parseJraPrintPageToTsv(source);
  assert.ok(result, "obstacle result should produce tabular data without ハロンタイム");
  const rows = result.split(/\r?\n/).map(line => line.split("\t"));
  const header = rows[0];
  assert.equal(rows[1][header.indexOf("レース番号")], "10");
  assert.equal(rows[1][header.indexOf("馬名")], "スマイルスルー");
  assert.equal(rows[1][header.indexOf("芝ダート")], "障害");
  assert.equal(rows[1][header.indexOf("調教師名")], "斉藤 崇史");
  assert.equal(rows[1][header.indexOf("単勝人気")], "3");
});

test("JRA result parser has no fixed 190-horse row limit", () => {
  const horseRows = Array.from({ length: 200 }, (_, index) => {
    const n = index + 1;
    const frame = ((n - 1) % 8) + 1;
    const horseNo = ((n - 1) % 18) + 1;
    const rank = ((n - 1) % 18) + 1;
    return rank + " 枠" + frame + "白 " + horseNo + " テストホース" + String(n).padStart(3, "0") +
      " 牡3 56.0 騎手名 1:12.1 38.1 444(0) 調教師名 1";
  });
  const source = [
    "2026年12月26日（土曜） 5回中山7日",
    "天候 曇",
    "ダート 重",
    "1レース",
    "2歳未勝利",
    "2歳 未勝利 牝［指定］ 馬齢 コース：1,200メートル（ダート・右）",
    "レース結果 1レース",
    "ハロンタイム 12.1 - 10.6 - 11.3 - 11.9 - 12.5 - 13.7",
    ...horseRows
  ].join("\n");
  const context = vm.createContext({
    String, Array, Number, RegExp, Math,
    parsedJraPrintRaceLapTimes: [], parsedJraPrintRaceLast4F: null, parsedJraPrintRaceLast3F: null
  });
  for (const name of ["parseJraHorseName", "stripJraHorseMark", "extractJraConditionText", "parseJraStandardResultTextToTsv", "parseSingleJraPrintPageToTsv", "parseJraPrintPageToTsv"]) {
    vm.runInContext(declarations.get(name), context);
  }
  const result = context.parseJraPrintPageToTsv(source);
  assert.ok(result, "200-row JRA result should be converted");
  const rows = result.split(/\r?\n/);
  assert.equal(rows.length - 1, 200, "all 200 horse rows should be retained");
  const header = rows[0].split("\t");
  const horseIndex = header.indexOf("馬名");
  assert.equal(rows[1].split("\t")[horseIndex], "テストホース001");
  assert.equal(rows[200].split("\t")[horseIndex], "テストホース200");
});

test("race details join saved past performances by normalized official race identity", () => {
  const context = vm.createContext({
    pastPerformances: [
      { raceDate: "2027-01-02", course: "中山", distance: 2000, surface: "芝", raceNumber: 3, horseName: "馬A", cornerOrder: "3-3-2-1" },
      { raceDate: "2027/01/02", course: "中山", distance: 2000, surface: "芝", raceNumber: 4, horseName: "馬B" },
      { raceDate: "2027-01-02", course: "東京", distance: 2000, surface: "芝", raceNumber: 3, horseName: "馬C" }
    ],
    Date, String, Number
  });
  vm.runInContext(declarations.get("normalizeRaceDate"), context);
  vm.runInContext(declarations.get("racePastRowsForRecord"), context);
  const rows = context.racePastRowsForRecord({
    raceDate: "2027/01/02", course: "中山", distance: 2000, surface: "芝", raceNumber: 3
  });
  assert.deepEqual(JSON.parse(JSON.stringify(rows.map(row => row.horseName))), ["馬A"]);
});

test("race details preserve entry snapshots and expose official lap and position fields", () => {
  assert.match(html, /entryHorses:next\.map\(h=>\(\{\.\.\.h\}\)\)/);
  assert.match(html, /entryCardRawText:document\.getElementById\("entryCardText"\)\?\.value/);
  assert.match(html, /レース情報・出馬表の詳細を開く/);
  assert.match(html, /全体ラップ/);
  assert.match(html, /コーナー通過順位/);
  assert.match(html, /この出馬表を現在の出走馬一覧へ呼び出す/);
});

test("all inline JavaScript blocks in the app parse successfully", () => {
  assert.ok(scripts.length > 0, "index.html should contain inline JavaScript");
  for (const script of scripts) {
    assert.doesNotThrow(() => acorn.parse(script, { ecmaVersion: "latest", sourceType: "script" }));
  }
});

async function makeHarness() {
  const factory = new IDBFactory();
  const request = factory.open("jra-storage-test-" + Math.random(), 1);
  request.onupgradeneeded = () => request.result.createObjectStore("appData", { keyPath: "key" });
  const db = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const alerts = [];
  const cache = new Map();
  const changed = new Set();
  const context = vm.createContext({
    appStorageCache: cache,
    appStorageChangedKeys: changed,
    appStorageReady: true,
    appStorageDb: db,
    APP_STORAGE_KEYS: ["jraHorsesV1", "jraPredictionsV1", "jraHistory", "jraPastPerformancesV1", "jraRaceRecordsV1", "jraHorseMemosV1"],
    APP_STORAGE_MIGRATION_KEY: "__jraStorageMigrationV2",
    openAppStorageDb: async () => db,
    isJraOfficialSourceName() { return false; },
    normalizeStoredJraOfficialPastRows(value) { return { value, changed: false }; },
    appStorageWriteQueue: Promise.resolve(),
    appStoragePendingWrites: 0,
    appStorageWriteFailed: false,
    storageMutationQueue: Promise.resolve(),
    storageInitializationPromise: Promise.resolve(),
    appStorageInitializationFailed: false,
    localStorage: (() => { const values = new Map(); return { getItem(key) { return values.has(key) ? values.get(key) : null; }, setItem(key, value) { values.set(key, value); }, removeItem(key) { values.delete(key); }, values }; })(),
    alert(message) { alerts.push(message); },
    console: { error() {}, info() {} },
    confirm() { return true; },
    document: { body: { style: {} }, getElementById(id) { return this.elements?.[id] || { id, disabled: false, textContent: "", style: {}, value: "", innerHTML: "", replaceChildren() {} }; }, elements: { storageSaveStatus: { textContent: "" } } },
    storageNotice: { textContent: "" },
    updateCourseChangeStatus() {},
    editingHorseIndex: null,
    lastCalculated: true,
    savingPrediction: false,
    savingResult: false,
    normalizeRaceDate() { return "2026-12-30"; },
    getSelectedDistance() { return 1600; },
    horses: [{ name: "Horse A", probability: 0.7, ev: 1.2 }],
    predictions: [],
    refreshPredictionSelect() {},
    showHistory() {},
    cancelHorseEdit() {},
    showHorses() {},
    renderPastPerformanceList() {},
    refreshPredictionSelect() {},
    showHistory() {},
    validateBackup() { return ""; },
    applyPastBulkTableEdits() {},
    clearPastPerformanceBulkInput() {},
    pastPerformanceBulkRows: [],
    pastPerformanceBulkRaceRecords: [],
    pastPerformances: [],
    raceRecords: [],
    Promise, Map, Set, Error
  });
  vm.runInContext([...declarations.values()].join("\n"), context);
  return { db, context, cache, changed, alerts };
}

function read(db, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("appData", "readonly");
    const request = tx.objectStore("appData").get(key);
    request.onsuccess = () => resolve(request.result?.value);
    request.onerror = () => reject(request.error);
  });
}

function putInitial(db, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("appData", "readwrite");
    tx.objectStore("appData").put({ key, value });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("initial write aborted"));
  });
}

function forceWriteAborts(db, count) {
  const original = db.transaction.bind(db);
  db.transaction = (...args) => {
    const tx = original(...args);
    if (count > 0 && args[1] === "readwrite") {
      count -= 1;
      Promise.resolve().then(() => { try { tx.abort(); } catch {} });
    }
    return tx;
  };
}

function forceNextWriteAbort(db) {
  const original = db.transaction.bind(db);
  let armed = true;
  db.transaction = (...args) => {
    const tx = original(...args);
    if (armed && args[1] === "readwrite") {
      armed = false;
      Promise.resolve().then(() => { try { tx.abort(); } catch {} });
    }
    return tx;
  };
}

test("persistBatch commits all keys in one successful transaction", async () => {
  const h = await makeHarness();
  h.cache.set("horses", ["old"]);
  h.cache.set("races", ["old"]);
  const ok = await h.context.persistBatch([["horses", ["new"]], ["races", ["new"]]]);
  assert.equal(ok, true);
  assert.deepEqual(await read(h.db, "horses"), ["new"]);
  assert.deepEqual(await read(h.db, "races"), ["new"]);
  assert.deepEqual(h.cache.get("horses"), ["new"]);
  assert.deepEqual(h.cache.get("races"), ["new"]);
});

test("persistBatch abort leaves every stored key unchanged and rolls cache back", async () => {
  const h = await makeHarness();
  await putInitial(h.db, "horses", ["old-horse"]);
  await putInitial(h.db, "races", ["old-race"]);
  h.cache.set("horses", ["old-horse"]);
  h.cache.set("races", ["old-race"]);
  forceNextWriteAbort(h.db);
  const ok = await h.context.persistBatch([["horses", ["new-horse"]], ["races", ["new-race"]]]);
  assert.equal(ok, false);
  assert.deepEqual(await read(h.db, "horses"), ["old-horse"]);
  assert.deepEqual(await read(h.db, "races"), ["old-race"]);
  assert.deepEqual(h.cache.get("horses"), ["old-horse"]);
  assert.deepEqual(h.cache.get("races"), ["old-race"]);
  assert.equal(h.alerts.length, 1);
});

test("persistAndWait resolves only after the individual write commits", async () => {
  const h = await makeHarness();
  h.cache.set("horses", ["old"]);
  const ok = await h.context.persistAndWait("horses", ["saved"]);
  assert.equal(ok, true);
  assert.deepEqual(await read(h.db, "horses"), ["saved"]);
});

test("persistAndWait reports abort and restores the prior cache value", async () => {
  const h = await makeHarness();
  await putInitial(h.db, "horses", ["stored"]);
  h.cache.set("horses", ["stored"]);
  forceNextWriteAbort(h.db);
  const ok = await h.context.persistAndWait("horses", ["not-saved"]);
  assert.equal(ok, false);
  assert.deepEqual(await read(h.db, "horses"), ["stored"]);
  assert.deepEqual(h.cache.get("horses"), ["stored"]);
  assert.equal(h.alerts.length, 1);
});


test("deleteHorse keeps both UI state and cached data intact when persistence aborts", async () => {
  const h = await makeHarness();
  const original = [{ name: "Horse A" }, { name: "Horse B" }];
  h.context.horses = original;
  h.cache.set("jraHorsesV1", original);
  forceNextWriteAbort(h.db);
  await h.context.deleteHorse(0);
  assert.deepEqual(h.context.horses.map(x => x.name), ["Horse A", "Horse B"]);
  assert.deepEqual(h.cache.get("jraHorsesV1").map(x => x.name), ["Horse A", "Horse B"]);
  assert.equal(h.context.horses.length, 2);
  assert.equal(h.alerts.length, 1);
});


test("overlapping failed writes do not restore a stale intermediate cache value", async () => {
  const h = await makeHarness();
  await putInitial(h.db, "horses", ["original"]);
  h.cache.set("horses", ["original"]);
  forceWriteAborts(h.db, 2);
  const first = h.context.persistAndWait("horses", ["first-attempt"]);
  const second = h.context.persistAndWait("horses", ["second-attempt"]);
  const results = await Promise.all([first, second]);
  assert.deepEqual(results, [false, false]);
  assert.deepEqual(await read(h.db, "horses"), ["original"]);
  assert.deepEqual(h.cache.get("horses"), ["original"]);
});


function setupRestoreState(context) {
  context.horses = [{ name: "Existing Horse" }];
  context.predictions = [{ id: "existing-prediction", horses: [] }];
  context.history = [{ date: "existing-history" }];
  context.pastPerformances = [{ id: "existing-past", horseName: "Existing Horse" }];
  context.raceRecords = [{ raceKey: "existing-race", lapTimes: [] }];
  context.commonMemos = { "Existing Horse": "keep" };
  context.pendingBackup = { data: {
    horses: [{ name: "Backup Horse" }],
    predictions: [{ id: "backup-prediction", horses: [] }],
    history: [{ date: "backup-history" }],
    pastPerformances: [{ id: "backup-past", horseName: "Backup Horse" }],
    raceRecords: [{ raceKey: "backup-race", lapTimes: [12.3] }],
    commonMemos: { "Backup Horse": "from backup" }
  }};
}

test("restoreBackup keeps every in-memory dataset unchanged when its atomic write aborts", async () => {
  const h = await makeHarness();
  setupRestoreState(h.context);
  const before = {
    horses: h.context.horses,
    predictions: h.context.predictions,
    history: h.context.history,
    pastPerformances: h.context.pastPerformances,
    raceRecords: h.context.raceRecords,
    commonMemos: h.context.commonMemos
  };
  forceNextWriteAbort(h.db);
  await h.context.restoreBackup();
  for (const key of Object.keys(before)) assert.equal(h.context[key], before[key], key + " reference should remain unchanged");
  assert.ok(h.context.pendingBackup, "failed restore should keep the selected backup available");
  assert.equal(h.alerts.length, 1);
});

test("restoreBackup commits all six datasets before replacing in-memory state", async () => {
  const h = await makeHarness();
  setupRestoreState(h.context);
  await h.context.restoreBackup();
  assert.equal(JSON.stringify(h.context.horses.map(x => x.name)), JSON.stringify(["Existing Horse", "Backup Horse"]), "restore did not commit; alerts=" + JSON.stringify(h.alerts) + "; pendingBackup=" + JSON.stringify(h.context.pendingBackup));
  assert.equal(JSON.stringify(h.context.predictions.map(x => x.id)), JSON.stringify(["existing-prediction", "backup-prediction"]));
  assert.equal(JSON.stringify(h.context.history.map(x => x.date)), JSON.stringify(["existing-history", "backup-history"]));
  assert.equal(JSON.stringify(h.context.pastPerformances.map(x => x.id)), JSON.stringify(["existing-past", "backup-past"]));
  assert.equal(JSON.stringify(h.context.raceRecords.map(x => x.raceKey)), JSON.stringify(["existing-race", "backup-race"]));
  assert.equal(h.context.commonMemos["Existing Horse"], "keep");
  assert.equal(h.context.commonMemos["Backup Horse"], "from backup");
  assert.equal(h.context.pendingBackup, null);
  for (const [key, expected] of [
    ["jraHorsesV1", h.context.horses],
    ["jraPredictionsV1", h.context.predictions],
    ["jraHistory", h.context.history],
    ["jraPastPerformancesV1", h.context.pastPerformances],
    ["jraRaceRecordsV1", h.context.raceRecords],
    ["jraHorseMemosV1", h.context.commonMemos]
  ]) assert.equal(JSON.stringify(await read(h.db, key)), JSON.stringify(expected), key);
});


function setupBulkImportState(h) {
  const context = h.context;
  context.pastPerformances = [{ id: "old-past", horseName: "Old Horse", raceDate: "2025-01-01", course: "東京", distance: 1600 }];
  context.raceRecords = [{ id: "old-race", raceKey: "old-race-key", lapTimes: [12.1] }];
  context.pastPerformanceBulkRows = [{
    errors: [], duplicate: false,
    record: { id: "new-past", horseName: "New Horse", raceDate: "2025-02-01", course: "中山", raceNumber: 1, distance: 1800, surface: "芝" }
  }];
  context.pastPerformanceBulkRaceRecords = [{
    id: "new-race", raceKey: "2025-02-01|中山|1|1800|芝", raceDate: "2025-02-01", course: "中山", raceNumber: 1, distance: 1800, surface: "芝", lapTimes: [12.2]
  }];
  h.cache.set("jraPastPerformancesV1", context.pastPerformances);
  h.cache.set("jraRaceRecordsV1", context.raceRecords);
}

test("bulk import restores both in-memory datasets and leaves IndexedDB unchanged on atomic abort", async () => {
  const h = await makeHarness();
  setupBulkImportState(h);
  await putInitial(h.db, "jraPastPerformancesV1", h.context.pastPerformances);
  await putInitial(h.db, "jraRaceRecordsV1", h.context.raceRecords);
  const oldPast = h.context.pastPerformances, oldRaces = h.context.raceRecords;
  forceNextWriteAbort(h.db);
  await h.context.importPastPerformanceBulk();
  assert.equal(JSON.stringify(h.context.pastPerformances), JSON.stringify(oldPast));
  assert.equal(JSON.stringify(h.context.raceRecords), JSON.stringify(oldRaces));
  assert.equal(JSON.stringify(await read(h.db, "jraPastPerformancesV1")), JSON.stringify(oldPast));
  assert.equal(JSON.stringify(await read(h.db, "jraRaceRecordsV1")), JSON.stringify(oldRaces));
  assert.equal(h.alerts.length, 1);
});

test("bulk overwrite restores existing records and keeps both storage keys unchanged on abort", async () => {
  const h = await makeHarness();
  setupBulkImportState(h);
  const oldPast = h.context.pastPerformances, oldRaces = h.context.raceRecords;
  await putInitial(h.db, "jraPastPerformancesV1", oldPast);
  await putInitial(h.db, "jraRaceRecordsV1", oldRaces);
  forceNextWriteAbort(h.db);
  await h.context.overwritePastPerformanceBulk();
  assert.equal(JSON.stringify(h.context.pastPerformances), JSON.stringify(oldPast));
  assert.equal(JSON.stringify(h.context.raceRecords), JSON.stringify(oldRaces));
  assert.equal(JSON.stringify(await read(h.db, "jraPastPerformancesV1")), JSON.stringify(oldPast));
  assert.equal(JSON.stringify(await read(h.db, "jraRaceRecordsV1")), JSON.stringify(oldRaces));
  assert.equal(h.alerts.length, 1);
});


test("bulk import commits both datasets together and only then clears the staged input", async () => {
  const h = await makeHarness();
  setupBulkImportState(h);
  const oldPast = h.context.pastPerformances;
  const oldRaces = h.context.raceRecords;
  await putInitial(h.db, "jraPastPerformancesV1", oldPast);
  await putInitial(h.db, "jraRaceRecordsV1", oldRaces);
  await h.context.importPastPerformanceBulk();
  assert.equal(h.context.pastPerformances.length, 2);
  assert.equal(h.context.raceRecords.length, 2);
  assert.equal(JSON.stringify(await read(h.db, "jraPastPerformancesV1")), JSON.stringify(h.context.pastPerformances));
  assert.equal(JSON.stringify(await read(h.db, "jraRaceRecordsV1")), JSON.stringify(h.context.raceRecords));
  assert.equal(h.context.pastPerformanceBulkRows.length, 1, "the staged parser data is not part of the saved-data reset stub");
});


test("failed prediction save restores the prior list and does not remove an unrelated first item", async () => {
  const h = await makeHarness();
  const existing = { id: "existing", winner: null, horses: [] };
  h.context.predictions = [existing];
  h.context.lastCalculated = true;
  h.context.document.elements = {
    race: { value: "11R Test" }, raceDate: { value: "2026/12/30" },
    course: { value: "中山" }, surface: { value: "芝" }, going: { value: "良" },
    raceStartTime: { value: "" }, raceMeeting: { value: "" }, raceAgeCondition: { value: "" },
    raceClass: { value: "" }, raceSexCondition: { value: "" }, raceWeightCondition: { value: "" },
    raceDirection: { value: "" }, previousCourseLayout: { value: "" }, courseLayout: { value: "" },
    predictionStatus: { textContent: "" }
  };
  forceNextWriteAbort(h.db);
  await h.context.savePrediction();
  assert.deepEqual(h.context.predictions.map(p => p.id), ["existing"]);
  assert.equal(h.context.savingPrediction, false);
});

test("failed result save restores the exact previous result fields", async () => {
  const h = await makeHarness();
  const prediction = { id: "p1", winner: "Old Winner", resultAt: "old-timestamp", horses: [{ name: "Horse A" }] };
  h.context.predictions = [prediction];
  h.context.document.elements = {
    predictionSelect: { value: "p1" }, winnerSelect: { value: "Horse A" },
    resultStatus: { textContent: "" }
  };
  forceNextWriteAbort(h.db);
  await h.context.saveResult();
  assert.equal(prediction.winner, "Old Winner");
  assert.equal(prediction.resultAt, "old-timestamp");
  assert.equal(h.context.savingResult, false);
});


test("failed past-performance deletion restores the original record list", async () => {
  const h = await makeHarness();
  const records = [{ id: "past-1", horseName: "Horse A" }, { id: "past-2", horseName: "Horse B" }];
  h.context.pastPerformances = records;
  forceNextWriteAbort(h.db);
  await h.context.deletePastPerformance("past-1");
  assert.deepEqual(h.context.pastPerformances.map(x => x.id), ["past-1", "past-2"]);
});

test("failed race-record deletion restores the original race list", async () => {
  const h = await makeHarness();
  const records = [{ raceKey: "race-1" }, { raceKey: "race-2" }];
  h.context.raceRecords = records;
  forceNextWriteAbort(h.db);
  await h.context.deleteRaceRecord("race-1");
  assert.deepEqual(h.context.raceRecords.map(x => x.raceKey), ["race-1", "race-2"]);
});

test("overlapping prediction and result saves stop after the first transaction fails", async () => {
  const h = await makeHarness();
  const existing = { id: "existing", winner: null, resultAt: null, horses: [{ name: "Horse A" }] };
  await putInitial(h.db, "jraPredictionsV1", [existing]);
  h.context.predictions = [existing];
  h.context.lastCalculated = true;
  h.context.horses = [{ name: "Horse B", probability: 0.4, ev: 1.1 }];
  h.context.document.elements = {
    race: { value: "11R Test" }, raceDate: { value: "2026/12/30" },
    course: { value: "中山" }, surface: { value: "芝" }, going: { value: "良" },
    raceStartTime: { value: "" }, raceMeeting: { value: "" }, raceAgeCondition: { value: "" },
    raceClass: { value: "" }, raceSexCondition: { value: "" }, raceWeightCondition: { value: "" },
    raceDirection: { value: "" }, previousCourseLayout: { value: "" }, courseLayout: { value: "" },
    predictionStatus: { textContent: "" }, predictionSelect: { value: "existing" },
    winnerSelect: { value: "Horse A" }, resultStatus: { textContent: "" }
  };
  forceNextWriteAbort(h.db);
  const first = h.context.savePrediction();
  const second = h.context.saveResult();
  await Promise.all([first, second]);
  assert.equal(h.context.predictions.length, 1, "failed new prediction must be rolled back");
  assert.equal(h.context.predictions[0].winner, null, "queued result save must be rolled back after the earlier write failure");
  assert.equal(JSON.stringify(await read(h.db, "jraPredictionsV1")), JSON.stringify([existing]));
  assert.equal(h.context.appStorageWriteFailed, true);
});


test("rapid duplicate prediction-save clicks enqueue only one save", async () => {
  const h = await makeHarness();
  h.context.predictions = [{ id: "existing", winner: null, horses: [] }];
  h.context.lastCalculated = true;
  h.context.horses = [{ name: "Horse B", probability: 0.4, ev: 1.1 }];
  h.context.document.elements = {
    race: { value: "11R Test" }, raceDate: { value: "2026/12/30" },
    course: { value: "中山" }, surface: { value: "芝" }, going: { value: "良" },
    raceStartTime: { value: "" }, raceMeeting: { value: "" }, raceAgeCondition: { value: "" },
    raceClass: { value: "" }, raceSexCondition: { value: "" }, raceWeightCondition: { value: "" },
    raceDirection: { value: "" }, previousCourseLayout: { value: "" }, courseLayout: { value: "" },
    predictionStatus: { textContent: "" }
  };
  await Promise.all([h.context.savePrediction(), h.context.savePrediction()]);
  assert.equal(h.context.predictions.length, 2, "only one new prediction should be added");
  assert.equal(JSON.stringify(await read(h.db, "jraPredictionsV1")), JSON.stringify(h.context.predictions));
  assert.equal(h.context.savingPrediction, false);
});

test("rapid duplicate result-save clicks enqueue only one result mutation", async () => {
  const h = await makeHarness();
  const prediction = { id: "p1", winner: null, resultAt: null, horses: [{ name: "Horse A" }] };
  h.context.predictions = [prediction];
  h.context.document.elements = {
    predictionSelect: { value: "p1" }, winnerSelect: { value: "Horse A" },
    resultStatus: { textContent: "" }
  };
  await Promise.all([h.context.saveResult(), h.context.saveResult()]);
  assert.equal(prediction.winner, "Horse A");
  assert.ok(prediction.resultAt);
  assert.equal(h.context.savingResult, false);
  assert.equal(JSON.stringify(await read(h.db, "jraPredictionsV1")), JSON.stringify(h.context.predictions));
});


test("startup does not write localStorage-derived past-performance data before IndexedDB loads", async () => {
  const storageSetup = html.slice(html.indexOf("const APP_STORAGE_KEYS"), html.indexOf("function openAppStorageDb"));
  assert.doesNotMatch(storageSetup, /persist\(["']jraPastPerformancesV1["']/);
  assert.doesNotMatch(storageSetup, /pastPerformances\s*=\s*pastPerformances\.map/);

  const h = await makeHarness();
  const indexedDbRows = [{ id: "newer-db-row", horseName: "DB Horse" }];
  const staleLocalRows = [{ id: "older-local-row", horseName: "Old Local Horse" }];
  await putInitial(h.db, "jraPastPerformancesV1", indexedDbRows);
  await putInitial(h.db, "__jraStorageMigrationV2", true);
  h.context.localStorage.setItem("jraPastPerformancesV1", JSON.stringify(staleLocalRows));
  h.context.appStorageReady = false;

  await h.context.initializeStorage();

  assert.deepEqual(JSON.parse(JSON.stringify(h.cache.get("jraPastPerformancesV1"))), indexedDbRows);
  assert.deepEqual(await read(h.db, "jraPastPerformancesV1"), indexedDbRows);
});

test("initial migration rescues legacy data once, but never resurrects it after an intentional empty save", async () => {
  const h = await makeHarness();
  h.context.appStorageReady = false;
  h.context.localStorage.setItem("jraHorsesV1", JSON.stringify([{ name: "Legacy Horse" }]));
  await putInitial(h.db, "jraHorsesV1", []);
  await h.context.initializeStorage();
  assert.deepEqual(JSON.parse(JSON.stringify(h.context.appStorageCache.get("jraHorsesV1"))), [{ name: "Legacy Horse" }]);
  assert.equal(await read(h.db, "__jraStorageMigrationV2"), true);

  // A real user-initiated empty save records its intent atomically with the empty value.
  assert.equal(await h.context.persistAndWait("jraHorsesV1", []), true);
  assert.equal(await read(h.db, "__jraIntentionalEmptyV1:jraHorsesV1"), true);
  h.context.appStorageCache.clear();
  h.context.appStorageReady = false;
  await h.context.initializeStorage();
  assert.deepEqual(JSON.parse(JSON.stringify(h.context.appStorageCache.get("jraHorsesV1"))), []);
  assert.deepEqual(await read(h.db, "jraHorsesV1"), []);
});

test("storage initialization failure locks editing when IndexedDB was opened", () => {
  const h = makeFailureHarness(true);
  h.context.handleStorageInitializationFailure(new Error("migration read failed"));
  assert.equal(h.context.document.body.style.pointerEvents, "none");
  assert.match(h.context.storageNotice.textContent, /保存件数は未確認/);
  assert.match(h.context.document.elements.pastStorageStatus.innerHTML, /登録・上書き・削除は無効/);
});

test("storage initialization failure locks editing when IndexedDB cannot be opened", () => {
  const h = makeFailureHarness(false);
  h.context.handleStorageInitializationFailure(new Error("IndexedDB unavailable"));
  assert.equal(h.context.document.body.style.pointerEvents, "none");
  assert.equal(h.context.appStorageInitializationFailed, true);
  assert.equal(h.context.appStorageReady, false);
  assert.match(h.context.storageNotice.textContent, /別の保存先へ切り替えるとデータが分かれる危険/);
  assert.match(h.context.document.elements.pastStorageStatus.innerHTML, /登録・上書き・削除は無効/);
});

test("storage quota percentage is bounded and handles unavailable estimates", () => {
  const context = vm.createContext({});
  vm.runInContext(declarations.get("getStorageQuotaPercent"), context);
  assert.equal(context.getStorageQuotaPercent({ usage: 80, quota: 100 }), 80);
  assert.equal(context.getStorageQuotaPercent({ usage: 120, quota: 100 }), 100);
  assert.equal(context.getStorageQuotaPercent({ usage: 0, quota: 100 }), 0);
  assert.equal(context.getStorageQuotaPercent({ usage: 10, quota: 0 }), null);
  assert.equal(context.getStorageQuotaPercent({}), null);
});

test("storage quota warnings escalate at 80 and 95 percent", () => {
  const context = vm.createContext({});
  vm.runInContext(declarations.get("getStorageQuotaWarning"), context);
  assert.match(context.getStorageQuotaWarning(79), /大きな逼迫は検出されていません/);
  assert.match(context.getStorageQuotaWarning(80), /使用率が高く/);
  assert.match(context.getStorageQuotaWarning(95), /非常に逼迫/);
  assert.match(context.getStorageQuotaWarning(null), /取得できません/);
});

test("backup creation is blocked while storage is unready, writing, or has a failed write", () => {
  const context = vm.createContext({
    appStorageReady: true,
    appStorageInitializationFailed: false,
    appStoragePendingWrites: 0,
    appStorageWriteFailed: false
  });
  vm.runInContext(declarations.get("isAppStorageSafeForBackup"), context);
  assert.equal(context.isAppStorageSafeForBackup(), true);
  context.appStoragePendingWrites = 1;
  assert.equal(context.isAppStorageSafeForBackup(), false);
  context.appStoragePendingWrites = 0;
  context.appStorageWriteFailed = true;
  assert.equal(context.isAppStorageSafeForBackup(), false);
  context.appStorageWriteFailed = false;
  context.appStorageReady = false;
  assert.equal(context.isAppStorageSafeForBackup(), false);
  context.appStorageReady = true;
  context.appStorageInitializationFailed = true;
  assert.equal(context.isAppStorageSafeForBackup(), false);
});

function makeFailureHarness(hasDatabase) {
  const body = { style: {} };
  const elements = { pastStorageStatus: { innerHTML: "" } };
  const context = vm.createContext({
    appStorageDb: hasDatabase ? {} : null,
    document: { body, elements, getElementById(id) { return elements[id] || null; } },
    storageNotice: { textContent: "" },
    console: { error() {} },
    updateAppStorageSaveStatus() {},
    updateCourseChangeStatus() {},
    showHorses() {},
    refreshPredictionSelect() {},
    showHistory() {},
    renderPastPerformanceList() {}
  });
  vm.runInContext(declarations.get("handleStorageInitializationFailure"), context);
  return { context };
}


test("ready mutations wait until storage initialization has completed", async () => {
  const h = await makeHarness();
  let release;
  h.context.storageInitializationPromise = new Promise(resolve => { release = resolve; });
  h.context.appStorageInitializationFailed = false;
  let ran = false;
  const pending = h.context.runReadyStorageMutation(() => { ran = true; });
  await Promise.resolve();
  assert.equal(ran, false);
  release();
  await pending;
  assert.equal(ran, true);
});

test("ready mutations are blocked after IndexedDB initialization fails", async () => {
  const h = await makeHarness();
  h.context.storageInitializationPromise = Promise.resolve();
  h.context.appStorageInitializationFailed = true;
  let ran = false;
  await h.context.runReadyStorageMutation(() => { ran = true; });
  assert.equal(ran, false);
});

test("failed past-performance edit restores the original list and keeps the edit panel open", async () => {
  const h = await makeHarness();
  const original = [{ id: "past-edit", horseName: "Horse A", raceDate: "2025-01-01", course: "東京", surface: "芝", distance: 1600 }];
  h.context.pastPerformances = original;
  h.context.validatePastPerformanceRecord = record => record;
  const panel = {
    dataset: { recordId: "past-edit" },
    querySelectorAll() {
      return [{ dataset: { field: "horseName" }, value: "Horse A Updated" }];
    },
    style: {}
  };
  h.context.document.elements = { pastPerformanceEditPanel: panel };
  forceNextWriteAbort(h.db);
  await h.context.savePastPerformanceEdit();
  assert.deepEqual(h.context.pastPerformances.map(x => x.horseName), ["Horse A"]);
  assert.equal(panel.dataset.recordId, "past-edit", "failed save should leave the edit session available");
  assert.equal(h.alerts.length, 1);
});

test("failed selected past-performance deletion restores every selected record", async () => {
  const h = await makeHarness();
  h.context.pastPerformances = [
    { id: "past-1", horseName: "Horse A" },
    { id: "past-2", horseName: "Horse B" },
    { id: "past-3", horseName: "Horse C" }
  ];
  h.context.document.querySelectorAll = selector => selector === ".past-delete-check:checked"
    ? [{ value: "past-1" }, { value: "past-3" }]
    : [];
  forceNextWriteAbort(h.db);
  await h.context.deleteSelectedPastPerformances();
  assert.deepEqual(h.context.pastPerformances.map(x => x.id), ["past-1", "past-2", "past-3"]);
  assert.equal(h.alerts.length, 1);
});

test("failed selected race-record deletion restores every selected race", async () => {
  const h = await makeHarness();
  h.context.raceRecords = [
    { raceKey: "race-1" },
    { raceKey: "race-2" },
    { raceKey: "race-3" }
  ];
  h.context.document.querySelectorAll = selector => selector === ".race-delete-check:checked"
    ? [{ value: "race-1" }, { value: "race-3" }]
    : [];
  forceNextWriteAbort(h.db);
  await h.context.deleteSelectedRaceRecords();
  assert.deepEqual(h.context.raceRecords.map(x => x.raceKey), ["race-1", "race-2", "race-3"]);
  assert.equal(h.alerts.length, 1);
});


test("completed migration stops safely when an IndexedDB key is missing but legacy data remains", async () => {
  const h = await makeHarness();
  h.context.appStorageReady = false;
  await putInitial(h.db, "__jraStorageMigrationV2", true);
  h.context.localStorage.setItem("jraHorsesV1", JSON.stringify([{ name: "Stale Legacy Horse" }]));

  // A missing key plus legacy data is ambiguous: never silently initialize an empty array.
  await assert.rejects(
    h.context.initializeStorage(),
    error => error.code === "APP_STORAGE_KEY_MISSING_AFTER_MIGRATION"
  );

  assert.equal(h.context.appStorageCache.has("jraHorsesV1"), false);
  assert.equal(await read(h.db, "jraHorsesV1"), undefined);
  assert.equal(h.context.appStorageReady, false);
});

test("completed migration stops safely when an existing IndexedDB key is empty but legacy data remains", async () => {
  const h = await makeHarness();
  h.context.appStorageReady = false;
  await putInitial(h.db, "__jraStorageMigrationV2", true);
  await putInitial(h.db, "jraHorsesV1", []);
  h.context.localStorage.setItem("jraHorsesV1", JSON.stringify([{ name: "Legacy Horse Still Present" }]));

  // An empty existing key is just as ambiguous as a missing key after migration.
  await assert.rejects(
    h.context.initializeStorage(),
    error => error.code === "APP_STORAGE_KEY_MISSING_AFTER_MIGRATION"
  );

  assert.equal(h.context.appStorageCache.has("jraHorsesV1"), false);
  assert.deepEqual(await read(h.db, "jraHorsesV1"), []);
  assert.equal(h.context.appStorageReady, false);
  assert.equal(h.context.localStorage.getItem("jraHorsesV1"), JSON.stringify([{ name: "Legacy Horse Still Present" }]));
});

test("completed migration may initialize a genuinely new empty key when no legacy data exists", async () => {
  const h = await makeHarness();
  h.context.appStorageReady = false;
  await putInitial(h.db, "__jraStorageMigrationV2", true);

  await h.context.initializeStorage();

  assert.deepEqual(JSON.parse(JSON.stringify(h.context.appStorageCache.get("jraHorsesV1"))), []);
  assert.deepEqual(await read(h.db, "jraHorsesV1"), []);
  assert.equal(h.context.appStorageReady, true);
});


test("initialized array cache does not fall back to stale localStorage when its value is null", async () => {
  const h = await makeHarness();
  h.cache.set("jraHorsesV1", null);
  h.context.localStorage.setItem("jraHorsesV1", JSON.stringify([{ name: "Stale Horse" }]));
  assert.deepEqual(JSON.parse(JSON.stringify(h.context.loadArray("jraHorsesV1"))), []);
});

test("initialized object cache does not fall back to stale localStorage when its value is null", async () => {
  const h = await makeHarness();
  h.cache.set("jraHorseMemosV1", null);
  h.context.localStorage.setItem("jraHorseMemosV1", JSON.stringify({ "Stale Horse": "old memo" }));
  assert.deepEqual(JSON.parse(JSON.stringify(h.context.loadObject("jraHorseMemosV1"))), {});
});


test("multi-key writes are refused when IndexedDB is unavailable instead of relying on non-atomic localStorage rollback", async () => {
  const h = await makeHarness();
  h.context.appStorageReady = false;
  h.context.appStorageDb = null;
  h.context.localStorage.setItem("horses", JSON.stringify(["old-horse"]));
  h.cache.set("horses", ["old-horse"]);

  const ok = await h.context.persistBatch([["horses", ["new-horse"]], ["races", ["new-race"]]]);

  assert.equal(ok, false);
  assert.equal(h.context.localStorage.getItem("horses"), JSON.stringify(["old-horse"]));
  assert.equal(h.context.localStorage.getItem("races"), null);
  assert.deepEqual(h.cache.get("horses"), ["old-horse"]);
  assert.equal(h.cache.has("races"), false);
  assert.equal(h.alerts.length, 1);
});

test("JRA original condition wording is extracted without normalization", () => {
  const helper = scripts.map(script => {
    const match = script.match(/function extractJraConditionText\(raw\)\{[\s\S]*?\n\}/);
    return match ? match[0] : "";
  }).find(Boolean);
  assert.ok(helper, "production JRA condition extractor should exist");
  const context = vm.createContext({ String });
  vm.runInContext(helper, context);
  for (const source of [
    "2歳 未勝利 [指定] 馬齢",
    "2歳 未勝利 （混合）［指定］ 馬齢",
    "2歳 オープン （国際）牡・牝（指定） 馬齢"
  ]) {
    assert.equal(context.extractJraConditionText(source), source);
  }
  const obstacleSource = [
    "2026年12月26日（土曜） 5回中山7日",
    "第149回農林水産省賞典 中山大障害[J･GⅠ]",
    "障害3歳以上",
    "",
    "オープン",
    "",
    "（国際）",
    "",
    "定量",
    "コース：4,100メートル（芝）"
  ].join("\n");
  assert.equal(
    context.extractJraConditionText(obstacleSource),
    "障害3歳以上 オープン （国際） 定量"
  );
});


test("JRA condition extraction keeps conditions joined to the course line", () => {
  const helper = scripts.map(script => {
    const match = script.match(/function extractJraConditionText\(raw\)\{[\s\S]*?\n\}/);
    return match ? match[0] : "";
  }).find(Boolean);
  assert.ok(helper, "production JRA condition extractor should exist");
  const context = vm.createContext({ String });
  vm.runInContext(helper, context);
  const cases = [
    ["2歳 未勝利 [指定] 馬齢 コース：1,200メートル（ダート・右）", "2歳 未勝利 [指定] 馬齢"],
    ["2歳未勝利\n2歳\n未勝利\n［指定］\n馬齢\nコース：1,200メートル（ダート・右）", "2歳 未勝利 ［指定］ 馬齢"],
    ["メイクデビュー中山\n2歳 新馬 （混合）［指定］ 馬齢 コース：1,600メートル（芝・右 外）", "2歳 新馬 （混合）［指定］ 馬齢"],
    ["ベストウィッシュカップ\n3歳以上 2勝クラス （混合）［指定］ 定量\nコース：1,200メートル（芝・右 外）", "3歳以上 2勝クラス （混合）［指定］ 定量"],
    ["3歳以上1勝クラス\n3歳以上\n1勝クラス\n（混合）［指定］\n定量\nコース：2,200メートル（芝・右 外）", "3歳以上 1勝クラス （混合）［指定］ 定量"],
    ["第43回ホープフルステークス[GⅠ]\n２歳\nオープン\n（国際）牡・牝（指定）\n馬齢\nコース：2,000メートル（芝・右）", "２歳 オープン （国際）牡・牝（指定） 馬齢"],
    ["２歳 未勝利 ［指定］ 馬齢 コース：1,800メートル（ダート・右）", "２歳 未勝利 ［指定］ 馬齢"],
    ["第149回農林水産省賞典 中山大障害[J･GⅠ]\n障害3歳以上\nオープン\n（国際）\n定量 コース：4,100メートル（芝）", "障害3歳以上 オープン （国際） 定量"]
  ];
  for (const [source, expected] of cases) {
    assert.equal(context.extractJraConditionText(source), expected);
  }
});


test("JRA race preview displays age and class together without sex or weight qualifiers", () => {
  const helper = scripts.map(script => {
    const match = script.match(/function formatJraRaceConditionLabel\(ageCondition,raceClass,conditionText\)\{[\s\S]*?\n\}/);
    return match ? match[0] : "";
  }).find(Boolean);
  assert.ok(helper, "production race condition label formatter should exist");
  const context = vm.createContext({ String });
  vm.runInContext(helper, context);
  assert.equal(context.formatJraRaceConditionLabel("3歳以上", "2勝クラス", "3歳以上 2勝クラス （混合）［指定］ 定量"), "3歳以上2勝クラス");
  assert.equal(context.formatJraRaceConditionLabel("2歳", "未勝利", "2歳 未勝利 ［指定］ 馬齢"), "2歳未勝利");
  assert.equal(context.formatJraRaceConditionLabel("障害3歳以上", "オープン", "障害3歳以上 オープン （国際） 定量"), "障害3歳以上オープン");
  assert.equal(context.formatJraRaceConditionLabel("", "", "条件原文"), "条件原文");
});


test("past-performance and race records have separate standalone data pages", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  for (const id of ["pastDataPage", "raceDataPage", "pastPerformanceList", "raceRecordsList", "pastDataPageCount", "raceDataPageCount"]) {
    assert.equal((html.match(new RegExp('id="' + id + '"', "g")) || []).length, 1, id + " should appear exactly once");
  }
  assert.match(html, /openDataPage\('past'\)/);
  assert.match(html, /openDataPage\('race'\)/);
  assert.match(html, /function openDataPage\(type\)/);
  assert.match(html, /function closeDataPage\(\)/);
  assert.match(html, /過去走データ <span id="pastDataPageCount"/);
  assert.match(html, /レース共通情報 <span id="raceDataPageCount"/);
});

test("JRA entry pedigree extraction reads sire, dam, and damsire without guessing missing values", () => {
  const h = vm.createContext({ String, Array, Object });
  vm.runInContext(declarations.get("extractJraPedigreeFromBlock"), h);
  assert.deepEqual(JSON.parse(JSON.stringify(h.extractJraPedigreeFromBlock([
    "父", "キズナ", "母", "キャットクイル", "母の父", "Storm Cat"
  ]))), { sire: "キズナ", dam: "キャットクイル", damsire: "Storm Cat" });
  assert.deepEqual(JSON.parse(JSON.stringify(h.extractJraPedigreeFromBlock([
    "父：ロードカナロア\t母：シーザリオ\t(母の父：スペシャルウィーク)"
  ]))), { sire: "ロードカナロア", dam: "シーザリオ", damsire: "スペシャルウィーク" });
  assert.deepEqual(JSON.parse(JSON.stringify(h.extractJraPedigreeFromBlock([
    "父", "シーザリオ", "母", "キャットクイル"
  ]))), { sire: "シーザリオ", dam: "キャットクイル", damsire: "" });
  assert.deepEqual(JSON.parse(JSON.stringify(h.extractJraPedigreeFromBlock(["父：キタサンブラック","母：ライジングクロス","(母の父：Cape Cross)"]))), { sire: "キタサンブラック", dam: "ライジングクロス", damsire: "Cape Cross" });
  assert.deepEqual(JSON.parse(JSON.stringify(h.extractJraPedigreeFromBlock([]))), { sire: "", dam: "", damsire: "" });
  assert.match(html, /sire:h\.sire\|\|existingHorse\.sire/);
  assert.match(html, /dam:h\.dam\|\|existingHorse\.dam/);
});


test("JRA vertical entry parser accepts frame and horse number on separate lines", () => {
  const source = [
    "2026年12月27日（日曜） 5回中山8日\t発走時刻：15時40分",
    "11レース",
    "第71回有馬記念GⅠ",
    "枠\t馬番\t馬名 / 単勝オッズ(人気)",
    "枠1白",
    "1",
    "クロワデュノール",
    "父：キタサンブラック",
    "母：ライジングクロス",
    "(母の父：Cape Cross)",
    "牡4/青鹿",
    "58.0kg",
    "C.デムーロ",
    "枠1白",
    "2",
    "ブリンカー着用",
    "ダノンデサイル",
    "父：エピファネイア",
    "母：トップデサイル",
    "(母の父：Congrats)",
    "牡5/栗",
    "58.0kg",
    "戸崎 圭太"
  ].join("\n");
  const h = vm.createContext({ String, Array, Number, RegExp, Math });
  h.document = { getElementById(id) { return id === "entryCardText" ? { value: source } : null; } };
  vm.runInContext(declarations.get("extractJraPedigreeFromBlock"), h);
  vm.runInContext(declarations.get("normalizeJraSexAge"), h);
  vm.runInContext(declarations.get("parseJraHorseName"), h);
  vm.runInContext(declarations.get("entryCardRows"), h);
  const result = h.entryCardRows();
  assert.equal(result.error, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(result.entries.map(x => [x.frameNumber, x.horseNumber, x.name, x.sire, x.dam, x.damsire]))), [
    [1, 1, "クロワデュノール", "キタサンブラック", "ライジングクロス", "Cape Cross"],
    [1, 2, "ダノンデサイル", "エピファネイア", "トップデサイル", "Congrats"]
  ]);
});


test("save status distinguishes queued writes, durable completion, and failures", () => {
  const h = vm.createContext({
    document: { getElementById() { return h.statusElement; } },
    updateStorageProtectionStatus() {},
    statusElement: { textContent: "" }
  });
  vm.runInContext("let appStoragePendingWrites = 0, appStorageWriteFailed = false;", h);
  for (const name of ["updateAppStorageSaveStatus", "beginAppStorageWrite", "finishAppStorageWrite"]) {
    vm.runInContext(declarations.get(name), h);
  }
  h.updateAppStorageSaveStatus("ready");
  assert.equal(h.statusElement.textContent, "保存状態：読み込み完了（変更なし）");
  h.beginAppStorageWrite();
  assert.equal(h.statusElement.textContent, "保存状態：保存中…");
  h.finishAppStorageWrite(true);
  assert.equal(h.statusElement.textContent, "保存状態：保存完了");

  // A failed write must remain sticky; starting another write must not make backups appear safe.
  h.beginAppStorageWrite();
  h.finishAppStorageWrite(false);
  assert.equal(h.statusElement.textContent, "保存状態：保存エラー。操作を止め、JSONバックアップを確認してください。");
  h.beginAppStorageWrite();
  assert.equal(h.statusElement.textContent, "保存状態：保存エラー。操作を止め、JSONバックアップを確認してください。");
  assert.equal(vm.runInContext("appStorageWriteFailed", h), true);
  h.beginAppStorageWrite();
  h.beginAppStorageWrite();
  h.finishAppStorageWrite(false);
  assert.equal(h.statusElement.textContent, "保存状態：保存エラー。操作を止め、JSONバックアップを確認してください。");
  h.finishAppStorageWrite(true);
  assert.equal(h.statusElement.textContent, "保存状態：保存エラー。操作を止め、JSONバックアップを確認してください。");
  h.finishAppStorageWrite(true);
  assert.equal(h.statusElement.textContent, "保存状態：保存エラー。操作を止め、JSONバックアップを確認してください。");
  assert.equal(vm.runInContext("appStoragePendingWrites", h), 0);
  assert.equal(vm.runInContext("appStorageWriteFailed", h), true);
});

test("normal writes fail closed before initialization and after any write failure", async () => {
  const h = await makeHarness();
  await putInitial(h.db, "jraHorsesV1", [{ name: "Existing horse" }]);
  h.context.localStorage.setItem("jraHorsesV1", JSON.stringify([{ name: "Legacy horse" }]));
  h.context.appStorageReady = false;

  assert.equal(await h.context.persistAndWait("jraHorsesV1", [{ name: "Must not write" }]), false);
  assert.equal(await h.context.persistBatch([["jraHorsesV1", [{ name: "Must not batch-write" }]]]), false);
  assert.equal(h.context.localStorage.getItem("jraHorsesV1"), JSON.stringify([{ name: "Legacy horse" }]));
  assert.deepEqual(await read(h.db, "jraHorsesV1"), [{ name: "Existing horse" }]);

  h.context.appStorageReady = true;
  h.context.appStorageWriteFailed = true;
  assert.equal(await h.context.persistAndWait("jraHorsesV1", [{ name: "Must not write after failure" }]), false);
  assert.equal(await h.context.persistBatch([["jraHorsesV1", [{ name: "Must not batch-write after failure" }]]]), false);
  assert.deepEqual(await read(h.db, "jraHorsesV1"), [{ name: "Existing horse" }]);
  assert.equal(h.context.localStorage.getItem("jraHorsesV1"), JSON.stringify([{ name: "Legacy horse" }]));
  assert.equal(h.alerts.length, 4);
  h.db.close();
});

test("a queued write is refused if an earlier queued write fails", async () => {
  const h = await makeHarness();
  await putInitial(h.db, "jraHorsesV1", [{ name: "Existing horse" }]);
  forceNextWriteAbort(h.db);
  const first = h.context.persistAndWait("jraHorsesV1", [{ name: "First attempted write" }]);
  const second = h.context.persistAndWait("jraHorsesV1", [{ name: "Second attempted write" }]);
  assert.equal(await first, false);
  assert.equal(await second, false);
  assert.equal(h.context.appStorageWriteFailed, true);
  assert.deepEqual(await read(h.db, "jraHorsesV1"), [{ name: "Existing horse" }]);
  assert.equal(h.context.appStoragePendingWrites, 0);
  h.db.close();
});

test("backup export includes an inventory while legacy version-1 backups remain valid", () => {
  const helper = scripts.map(script => {
    const match = script.match(/function validateBackup\(data\)\{[\s\S]*?\n\}/);
    return match ? match[0] : "";
  }).find(Boolean);
  assert.ok(helper, "production backup validator should exist");
  const h = vm.createContext({ Array, Object, String, Set });
  vm.runInContext(helper, h);
  const legacy = {
    app: "JRA VALUE MASTER",
    version: 1,
    exportedAt: "2027-01-02T00:00:00.000Z",
    data: { predictions: [], history: [], commonMemos: {} }
  };
  assert.equal(h.validateBackup(legacy), "");
  const withInventory = {
    ...legacy,
    counts: { horses: 0, predictions: 0, history: 0, pastPerformances: 0, raceRecords: 0, commonMemos: 0, total: 0 }
  };
  assert.equal(h.validateBackup(withInventory), "");
  assert.ok(html.includes("const counts={horses:horses.length,predictions:predictions.length,history:history.length,pastPerformances:pastPerformances.length,raceRecords:raceRecords.length,commonMemos:Object.keys(commonMemos||{}).length}"));
  assert.ok(html.includes("exportedAt:new Date().toISOString(),counts,data"));
});


test("storage diagnostics inspect existing stores read-only and never create a database", async () => {
  const h = await makeHarness();
  await putInitial(h.db, "jraHorsesV1", [{ name: "private horse name" }]);
  await putInitial(h.db, "__jraStorageMigrationV2", true);
  h.context.localStorage.setItem("jraHistory", JSON.stringify([{ result: "legacy" }]));
  const modes = [];
  const original = h.db.transaction.bind(h.db);
  h.db.transaction = (...args) => { modes.push(args[1] || "readonly"); return original(...args); };
  const report = await h.context.collectStorageDiagnostics();
  assert.equal(report.access, "read-only");
  assert.equal(report.database.opened, true);
  assert.equal(report.migration.indexedDb.present, true);
  assert.equal(report.items.horses.indexedDb.count, 1);
  assert.equal(report.items.history.legacyLocalStorage.count, 1);
  assert.ok(modes.length > 0);
  assert.ok(modes.every(mode => mode === "readonly"));
  assert.equal(JSON.stringify(report).includes("private horse name"), false);
});

test("storage diagnostics do not open or create a database when no existing connection is available", async () => {
  const h = await makeHarness();
  h.context.appStorageDb = null;
  h.context.localStorage.setItem("jraHorsesV1", JSON.stringify([{ name: "private horse name" }]));
  const report = await h.context.collectStorageDiagnostics();
  assert.equal(report.database.opened, false);
  assert.equal(report.items.horses.indexedDb.type, "not-inspected");
  assert.equal(report.items.horses.legacyLocalStorage.count, 1);
  assert.equal(JSON.stringify(report).includes("private horse name"), false);
});


test("isolated storage self-test never accesses production app storage and cleans up its temporary database", () => {
  const source = declarations.get("runIsolatedStorageSelfTest");
  assert.ok(source, "isolated storage self-test should exist");
  assert.match(source, /JRA_VALUE_MASTER_SELF_TEST_/);
  assert.match(source, /indexedDB\.open\(databaseName,1\)/);
  assert.match(source, /indexedDB\.deleteDatabase\(databaseName\)/);
  assert.match(source, /transaction\.objectStore\("probe"\)\.put/);
  assert.match(source, /transaction\.objectStore\("probe"\)\.get/);
  assert.doesNotMatch(source, /JRA_VALUE_MASTER_DB|localStorage|appStorageCache|APP_STORAGE_KEYS|persist\(/);
  assert.match(html, /id="runStorageSelfTestButton" onclick="runIsolatedStorageSelfTest\(\)"/);
  assert.match(html, /id="storageSelfTestResult"/);
});


test("normal save roundtrip uses the production save queue and verifies after reload without touching user keys", () => {
  const source = declarations.get("runNormalSaveRoundTripTest");
  assert.ok(source, "normal save roundtrip test should exist");
  assert.match(source, /__jraNormalSaveRoundTripTestV1__/);
  assert.match(source, /persistAndWait\(key,/);
  assert.match(source, /readAppStorage\(appStorageDb,key\)/);
  assert.match(source, /transaction\("appData","readwrite"\)/);
  assert.match(source, /objectStore\("appData"\)\.delete\(key\)/);
  assert.match(source, /normalSaveTestStartedThisPage/);
  assert.doesNotMatch(source, /localStorage|APP_STORAGE_KEYS|restoreBackup|horses\s*=|predictions\s*=/);
  assert.match(html, /id="runNormalSaveRoundTripButton" onclick="runNormalSaveRoundTripTest\(\)"/);
  assert.match(html, /id="normalSaveRoundTripResult"/);
});

test("production DB self-test round-trips and deletes only its temporary appData key", async () => {
  const factory = new IDBFactory();
  const db = await new Promise((resolve, reject) => {
    const request = factory.open("JRA_VALUE_MASTER_DB", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("appData", { keyPath: "key" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => {
    const tx = db.transaction("appData", "readwrite");
    tx.objectStore("appData").put({ key: "jraHorsesV1", value: [{ name: "Existing horse" }] });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  const elements = {
    productionStorageSelfTestResult: { textContent: "" },
    runProductionStorageSelfTestButton: { disabled: false }
  };
  const h = vm.createContext({
    Date, Math, Promise, Error, String,
    appStorageReady: true,
    appStorageDb: db,
    appStorageInitializationFailed: false,
    appStorageWriteFailed: false,
    appStoragePendingWrites: 0,
    appStorageWriteQueue: Promise.resolve(),
    document: { getElementById(id) { return elements[id] || null; } },
    updateAppStorageSaveStatus() {}
  });
  vm.runInContext(declarations.get("runProductionStorageSelfTest"), h);
  await h.runProductionStorageSelfTest();
  assert.match(elements.productionStorageSelfTestResult.textContent, /テスト成功/);
  assert.equal(elements.runProductionStorageSelfTestButton.disabled, false);
  const remaining = await new Promise((resolve, reject) => {
    const tx = db.transaction("appData", "readonly");
    const request = tx.objectStore("appData").getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  assert.deepEqual(JSON.parse(JSON.stringify(remaining)), [
    { key: "jraHorsesV1", value: [{ name: "Existing horse" }] }
  ]);
  db.close();
});

test("production DB self-test refuses to run when app storage is not ready", async () => {
  const elements = {
    productionStorageSelfTestResult: { textContent: "" },
    runProductionStorageSelfTestButton: { disabled: false }
  };
  const h = vm.createContext({
    document: { getElementById(id) { return elements[id] || null; } },
    appStorageReady: false,
    appStorageDb: null
  });
  vm.runInContext(declarations.get("runProductionStorageSelfTest"), h);
  await h.runProductionStorageSelfTest();
  assert.match(elements.productionStorageSelfTestResult.textContent, /準備できていない/);
});

test("record mutations stop when identifiers or overwrite keys are ambiguous", () => {
  const source = name => declarations.get(name);
  assert.match(source("deletePastPerformanceUnlocked"), /matches\.length!==1/);
  assert.match(source("deleteRaceRecordUnlocked"), /matches\.length!==1/);
  assert.match(source("deleteSelectedPastPerformancesUnlocked"), /重複IDがあります/);
  assert.match(source("deleteSelectedRaceRecordsUnlocked"), /重複したレース識別キーがあります/);
  assert.match(source("savePastPerformanceEditUnlocked"), /matchingRecords\.length!==1/);
  assert.match(source("overwritePastPerformanceBulkUnlocked"), /existingPastKeys\.some/);
  assert.match(source("overwritePastPerformanceBulkUnlocked"), /existingRaceKeys\.some/);
  assert.doesNotMatch(source("registerEntryCardUnlocked"), /horses\.find\(x=>Number\(x\.horseNumber\)/);
});


test("result saving and entry-card registration stop on ambiguous existing identifiers", () => {
  const resultSource = declarations.get("saveResultUnlocked");
  assert.match(resultSource, /matchingPredictions=predictions\.filter\(x=>x\.id===id\)/);
  assert.match(resultSource, /matchingPredictions\.length!==1/);
  assert.match(resultSource, /誤更新防止のため結果保存を中止しました/);

  const entrySource = declarations.get("registerEntryCardUnlocked");
  assert.match(entrySource, /matchingRaceRecords=raceRecords\.filter\(r=>sameRaceRecordIdentity\(r,/);
  assert.match(entrySource, /matchingRaceRecords\.length>1/);
  assert.match(entrySource, /誤更新防止のため出馬表登録を中止しました/);
});


test("backup validation rejects duplicate identifiers and inconsistent inventory without breaking legacy backups", () => {
  const helper = scripts.map(script => {
    const match = script.match(/function validateBackup\(data\)\{[\s\S]*?\n\}/);
    return match ? match[0] : "";
  }).find(Boolean);
  assert.ok(helper, "production backup validator should exist");
  const h = vm.createContext({ Array, Object, String, Set, Number });
  vm.runInContext(helper, h);
  const valid = {
    app: "JRA VALUE MASTER",
    version: 1,
    data: {
      horses: [],
      predictions: [{ id: "p1", horses: [] }],
      history: [],
      pastPerformances: [{ id: "pp1", horseName: "Horse", source: { name: "JRA公式貼付" } }],
      raceRecords: [{ raceKey: "2027/01/01|東京|1|1600|芝" }],
      commonMemos: {}
    },
    counts: { horses: 0, predictions: 1, history: 0, pastPerformances: 1, raceRecords: 1, commonMemos: 0, total: 3 }
  };
  assert.equal(h.validateBackup(valid), "");
  assert.match(h.validateBackup({ ...valid, counts: { ...valid.counts, total: 99 } }), /件数情報/);
  assert.match(h.validateBackup({ ...valid, data: { ...valid.data, predictions: [...valid.data.predictions, { id: "p1", horses: [] }] } }), /予測IDが重複/);
  assert.match(h.validateBackup({ ...valid, data: { ...valid.data, pastPerformances: [...valid.data.pastPerformances, { ...valid.data.pastPerformances[0] }] } }), /過去走IDが重複/);
  assert.match(h.validateBackup({ ...valid, data: { ...valid.data, raceRecords: [...valid.data.raceRecords, { ...valid.data.raceRecords[0] }] } }), /レース識別キーが重複/);
  const legacy = { app: "JRA VALUE MASTER", version: 1, data: { predictions: [], history: [], commonMemos: {} } };
  assert.equal(h.validateBackup(legacy), "");
});

test("horse profile provides safe name editing and persists linked records atomically", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.match(html, /id="horseProfileNameInput"/);
  assert.match(html, /onclick="saveHorseProfileName\(\)"/);
  const start = html.indexOf("async function saveHorseProfileName()");
  const end = html.indexOf("function closeHorseProfile()", start);
  assert.ok(start >= 0 && end > start, "horse profile rename handler should exist");
  const source = html.slice(start, end);
  for (const key of ["jraHorsesV1", "jraPredictionsV1", "jraHistory", "jraPastPerformancesV1", "jraHorseMemosV1"]) assert.ok(source.includes(key), key);
  assert.match(source, /persistBatch/);
  assert.match(source, /JRA公式の貼り付け原文は変更しません/);
  assert.match(source, /horses\.filter\(h=>h\.name===oldName\)\.length!==1/);
  assert.match(source, /horses\.some\(h=>h\.name===nextName\)/);
  assert.match(source, /record\.horseName===oldName\?\{\.\.\.record,horseName:nextName\}/);
});


test("distance comparison classifies extension, reduction, same distance, and surface-matched history", () => {
  const h = vm.createContext({ Array, Number, String });
  vm.runInContext(declarations.get("summarizeDistanceChange"), h);
  const rows = [
    { raceDate: "2026-12-20", distance: 1600, surface: "芝", finishPosition: 5 },
    { raceDate: "2026-11-20", distance: 2000, surface: "芝", finishPosition: 1 },
    { raceDate: "2026-10-20", distance: 1800, surface: "芝", finishPosition: 3 },
    { raceDate: "2026-09-20", distance: 2000, surface: "ダート", finishPosition: 2 }
  ];
  const extension = h.summarizeDistanceChange(rows, 2000, "芝");
  assert.equal(extension.previousDistance, 1600);
  assert.equal(extension.delta, 400);
  assert.equal(extension.changeLabel, "延長 +400m");
  assert.equal(extension.band.starts, 2);
  assert.equal(extension.band.wins, 1);
  assert.equal(extension.band.top3, 2);
  assert.equal(extension.exact.starts, 1);

  const reduction = h.summarizeDistanceChange(rows, 1200, "芝");
  assert.equal(reduction.delta, -400);
  assert.equal(reduction.changeLabel, "短縮 -400m");

  const same = h.summarizeDistanceChange(rows, 1600, "芝");
  assert.equal(same.delta, 0);
  assert.equal(same.changeLabel, "同距離");

  const missing = h.summarizeDistanceChange([], 1600, "芝");
  assert.equal(missing.previous, null);
  assert.equal(missing.changeLabel, "前走データなし");
  assert.equal(missing.band.starts, 0);
});


test("jockey comparison detects change, continuation, missing names, and surface-specific records", () => {
  const h = vm.createContext({ Array, Number, String });
  for (const name of ["normalizeJockeyComparisonName", "summarizeJockeySurface", "classifyJockeyChange"]) {
    vm.runInContext(declarations.get(name), h);
  }
  assert.equal(h.normalizeJockeyComparisonName(" ▲ Ｃ．ルメール "), "Ｃ．ルメール");
  assert.deepEqual(JSON.parse(JSON.stringify(h.classifyJockeyChange("川田将雅", "横山武史"))), { status: "乗り替わり", changed: true });
  assert.deepEqual(JSON.parse(JSON.stringify(h.classifyJockeyChange(" ▲川田 将雅", "川田将雅"))), { status: "継続騎乗", changed: false });
  assert.equal(h.classifyJockeyChange("川田将雅", "").status, "今回騎手未取得");
  assert.equal(h.classifyJockeyChange("", "横山武史").status, "前走騎手未取得");

  const rows = [
    { jockey: "川田将雅", surface: "芝", finishPosition: 1 },
    { jockey: "川田将雅", surface: "芝", finishPosition: 4 },
    { jockey: "川田将雅", surface: "ダート", finishPosition: 2 },
    { jockey: "横山武史", surface: "芝", finishPosition: 3 },
    { jockey: "", surface: "芝", finishPosition: 1 }
  ];
  const turf = h.summarizeJockeySurface(rows, "川田 将雅", "芝");
  assert.equal(turf.starts, 2);
  assert.equal(turf.wins, 1);
  assert.equal(turf.top3, 1);
  const dirt = h.summarizeJockeySurface(rows, "川田将雅", "ダート");
  assert.equal(dirt.starts, 1);
  assert.equal(dirt.wins, 0);
  assert.equal(dirt.top3, 1);
  const missing = h.summarizeJockeySurface(rows, "", "芝");
  assert.equal(missing.starts, 0);
});
