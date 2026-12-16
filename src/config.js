/**
 * 把你们的名字填在这里。
 * me  你的名字
 * her 她的名字
 * 留空也能看：夜空上会写成「你」和「我」。
 * 改完推送到 main，GitHub Pages 会自动重新发布。
 */
export const couple = {
  me: "",
  her: "",
};

export const newYear = {
  targetISO: "2027-01-01T00:00:00+08:00",
  label: "2027",
};

export const whispers = [
  "点一下夜空，我放烟花给你看",
  "按住不放，会开出一颗心",
  "想听的话，点一下右上角",
  "也可以什么都不做，就在这里停一会儿",
  "零点还没到，好话可以先说",
];

export const celebrationLines = [
  "新年快乐",
  "明年也请多指教",
  "烟花会灭，喜欢不会",
  "这一秒，有你",
  "想和你一起",
  "新的一年",
];

export const wishes = [
  "过得轻松",
  "走到想去的地方",
  "回头还能看见我",
  "身体好好的",
  "每天都有一点甜",
  "新的一年，慢慢来",
  "我们都在",
];

export const letter = {
  title: "在零点之前",
  before: [
    "这一年里，有很多时刻其实很安静。安静，但因为你在，就值得被记住。",
    "我把跨年的夜空留成这一页。你点哪里，哪里就亮一下。像我想对你说的那些话：不太喧哗，但都是真的。",
    "别人用这一夜翻过一张旧日历。我想用这一夜，认真跟你说一声：明年也请多指教。",
    "新的一年，不想对你许太满的愿。太满的句子，风一吹就散。我只认真留三句。",
  ],
  vows: [
    "其一，愿你过得轻松。忙也可以，但不要把自己弄丢。",
    "其二，愿你想去的地方，最后都走到。",
    "其三，愿你回头的时候，我还在。",
  ],
  after: [
    "如果零点的钟声响起来，你正好在笑，那这一年就已经开始得很好了。",
    "烟花会灭。我的喜欢不会。",
    "新一年的第一秒，请你站在我旁边。",
  ],
};

export function names() {
  const me = couple.me.trim();
  const her = couple.her.trim();
  return {
    me,
    her,
    meText: me || "我",
    herText: her || "你",
    toLine: her ? `写给 ${her}` : "写给你",
    fromLine: me || "爱你的人",
    endLine: me && her ? `${me} 与 ${her} · ${newYear.label}` : `${newYear.label} · 从这一秒开始`,
  };
}
