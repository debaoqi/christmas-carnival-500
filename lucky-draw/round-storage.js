/*
 * 场次数据隔离（需在抽奖程序之前加载）
 * 抽奖程序把配置/结果/名单存在固定的 localStorage 键里（config、result、newLottery、list），
 * 各专场会互相覆盖。这里按地址参数 ?round=100 / ?round=50 给键名加前缀：
 * - 200赛地专场（无参数）：沿用原键名，已有数据不受影响；抽奖总人数 200（200个名额）
 * - 100赛地专场：使用 r100:config 等独立键名；抽奖总人数 100（100个名额）
 * - 50赛地专场：使用 r50:config 等独立键名；抽奖总人数 100（100个名额）
 * 同时把"重置全部数据"用到的 localStorage.clear() 改成只清本场次的键，
 * 避免误删另一个场次和选号页的数据。
 * 另外设置每天的固定奖项和抽取方式（见下方说明），重置后依然保留。
 */
(function () {
    var round = new URLSearchParams(location.search).get('round') || '200';
    var PREFIX = 'christmas500:r' + round + ':';
    var KEYS = ['config', 'result', 'newLottery', 'list'];

    var proto = Storage.prototype;
    var getItem = proto.getItem;
    var setItem = proto.setItem;
    var removeItem = proto.removeItem;

    function key(k) { return KEYS.indexOf(k) >= 0 ? PREFIX + k : k; }

    proto.getItem = function (k) { return getItem.call(this, key(k)); };
    proto.setItem = function (k, v) { return setItem.call(this, key(k), v); };
    proto.removeItem = function (k) { return removeItem.call(this, key(k)); };
    proto.clear = function () {
        var self = this;
        KEYS.forEach(function (k) { removeItem.call(self, PREFIX + k); });
    };

    // 各专场的抽奖总人数（号码范围 1～N）；未列出的按抽奖程序默认 500
    var NUMBER_BY_ROUND = { '50': 500, '100': 500, '200': 500 };
    var number = NUMBER_BY_ROUND[round];

    /*
     * 每天的固定奖项（重置后依然保留）：
     * - 特等奖 1 个：只有 19号（round=100）和 20号（round=200）有；18号（round=50）没有
     * - 一等奖 5 个、二等奖 50 个、三等奖 100 个：每天都有
     * 抽取方式：特等奖、一等奖一个一个抽；二等奖每次抽 2 个或 5 个；三等奖每次抽 5 个或 10 个
     */
    var HAS_SPECIAL = round === '100' || round === '200';
    function defaultConfig() {
        var c = { name: '幸运抽大奖', number: number || 500 };
        if (HAS_SPECIAL) c.specialAward = 1;
        c.firstPrize = 5;
        c.secondPrize = 50;
        c.thirdPrize = 100;
        return c;
    }
    function defaultNewLottery() {
        var l = [];
        if (HAS_SPECIAL) l.push({ key: 'specialAward', name: '特等奖' });
        l.push({ key: 'secondPrize', name: '二等奖' });
        l.push({ key: 'thirdPrize', name: '三等奖' });
        return l;
    }
    function defaultResult() {
        var r = {};
        if (HAS_SPECIAL) r.specialAward = [];
        r.firstPrize = [];
        r.secondPrize = [];
        r.thirdPrize = [];
        return r;
    }
    function readJSON(k) { try { return JSON.parse(getItem.call(localStorage, PREFIX + k)); } catch (e) { return null; } }
    function writeJSON(k, v) { setItem.call(localStorage, PREFIX + k, JSON.stringify(v)); }

    // 写入默认奖项（重置时也调用），抽奖程序随后读取
    function persistDefaults() {
        writeJSON('config', defaultConfig());
        writeJSON('newLottery', defaultNewLottery());
        return true;
    }

    var MIGRATED = PREFIX + 'prizesV2';
    var saved = readJSON('config');
    if (!saved) {
        // 首次打开：写入默认配置和奖项
        persistDefaults();
        writeJSON('result', defaultResult());
        setItem.call(localStorage, MIGRATED, '1');
    } else {
        if (number && Number(saved.number) !== number) saved.number = number;
        if (getItem.call(localStorage, MIGRATED) !== '1') {
            // 以前保存过配置：按新的奖项设置更新（保留标题、人数和自己加的其它奖项）
            var d = defaultConfig(), merged = { name: saved.name || d.name, number: saved.number || d.number };
            Object.keys(d).forEach(function (k) { if (k !== 'name' && k !== 'number') merged[k] = d[k]; });
            Object.keys(saved).forEach(function (k) {
                if (!(k in merged) && k !== 'specialAward') merged[k] = saved[k];
            });
            saved = merged;

            var lot = defaultNewLottery();
            (readJSON('newLottery') || []).forEach(function (e) {
                if (e && e.key !== 'specialAward' && !lot.some(function (x) { return x.key === e.key || x.name === e.name; })) lot.push(e);
            });
            writeJSON('newLottery', lot);

            var res = defaultResult(), old = readJSON('result') || {};
            Object.keys(old).forEach(function (k) { if (k in res || k in saved) res[k] = old[k] || []; });
            writeJSON('result', res);
            setItem.call(localStorage, MIGRATED, '1');
        }
        writeJSON('config', saved);
    }

    // 抽取方式（每次抽几个）
    var MODES_ALL = [{ label: '抽1人', value: 1 }, { label: '抽5人', value: 5 }, { label: '一次抽取完', value: 0 }, { label: '自定义', value: 99 }];
    var MODES_BY_PRIZE = {
        specialAward: [{ label: '抽1人', value: 1 }],
        firstPrize: [{ label: '抽1人', value: 1 }],
        secondPrize: [{ label: '抽2人', value: 2 }, { label: '抽5人', value: 5 }],
        thirdPrize: [{ label: '抽5人', value: 5 }, { label: '抽10人', value: 10 }]
    };
    window.LUCKY_DRAW_MODES = function (category) { return MODES_BY_PRIZE[category] || MODES_ALL; };
    window.LUCKY_DRAW_DEFAULTS = {
        config: defaultConfig,
        newLottery: defaultNewLottery,
        result: defaultResult,
        persist: persistDefaults
    };

    window.LUCKY_DRAW_ROUND = round;
    window.LUCKY_DRAW_NUMBER = number || null;
})();
