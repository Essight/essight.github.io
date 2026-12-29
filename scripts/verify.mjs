import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSite } from "../lib/build-site.mjs";
import { renderMarkdown } from "../lib/markdown.mjs";
import { extractToc, readingMinutes } from "../lib/reading.mjs";

const root = path.resolve(import.meta.dirname, "..");
let failed = 0;

function check(condition, message) {
  if (condition) {
    console.log(`通过：${message}`);
    return;
  }
  failed += 1;
  console.error(`失败：${message}`);
}

function readArticleJsonLd(html) {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)];
  if (blocks.length !== 1) return { error: `结构化数据脚本数量为 ${blocks.length}` };
  try {
    return { data: JSON.parse(blocks[0][1]) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

function expectThrow(fn, pattern, message) {
  try {
    fn();
    check(false, `${message}（没有抛出错误）`);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    const shown = text.length > 240 ? `${text.slice(0, 240)}…` : text;
    check(pattern.test(text), `${message}（${shown}）`);
  }
}

function writePost(dir, name, content) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), content);
}

function buildFixture(postsDir, outDir) {
  return buildSite({
    root,
    postsDir,
    outDir,
    publicDir: path.join(root, "public"),
  });
}

const real = buildSite({ root });
const index = fs.readFileSync(path.join(real.outDir, "index.html"), "utf8");
const method = fs.readFileSync(path.join(real.outDir, "method", "index.html"), "utf8");
const notFound = fs.readFileSync(path.join(real.outDir, "404.html"), "utf8");
const sitemap = fs.readFileSync(path.join(real.outDir, "sitemap.xml"), "utf8");
const feed = fs.readFileSync(path.join(real.outDir, "feed.xml"), "utf8");
const robots = fs.readFileSync(path.join(real.outDir, "robots.txt"), "utf8");
const cssHref = index.match(/href="(\/assets\/site\.[0-9a-f]{8}\.css)"/)?.[1] ?? "";
const filtersHref = index.match(/src="(\/assets\/filters\.[0-9a-f]{8}\.js)"/)?.[1] ?? "";
const exhibitHref = method.match(/src="(\/assets\/exhibit\.[0-9a-f]{8}\.js)"/)?.[1] ?? "";
const css = cssHref ? fs.readFileSync(path.join(real.outDir, cssHref.slice(1)), "utf8") : "";
const katexCss = fs.readFileSync(path.join(real.outDir, "assets", "katex", "katex.min.css"), "utf8");

check(real.posts === 8, "正式构建包含八篇文章");
check(index.includes("萃见札记"), "首页有中文名称");
check(index.includes('<body class="read">'), "首页使用文章列表阅读壳");
check(index.includes('content="light dark"'), "首页跟随系统深浅色");
check(!index.includes("exhibit."), "首页不加载展示页脚本");
check(index.includes('href="/method/"'), "首页顶部包含方法展演页入口");
check(index.includes('href="/" aria-current="page">文章</a>'), "首页导航标出当前页为文章");
check(Boolean(filtersHref) && fs.existsSync(path.join(real.outDir, filtersHref.slice(1))), "首页使用带内容指纹的筛选脚本");
const archiveHead = index.slice(index.indexOf('class="home-archive"'), index.indexOf('id="archive-heading"'));
check(!archiveHead.includes("kicker") && !archiveHead.includes("萃见札记"), "文章区标题上方不再重复眉标");
check(!css.includes(".archive h2::after"), "文章标题没有装饰圆点");
check(index.includes("Essight Notes"), "首页有英文名称");
check(!index.includes("数据科学专栏"), "首页不再使用旧栏目名");
check(!method.includes("数据科学专栏"), "方法页不再使用旧栏目名");
check(!notFound.includes("数据科学专栏"), "404 不再使用旧栏目名");
check(feed.includes("萃见札记 · Essight Notes"), "订阅源使用正式名称");
check(!index.includes("暂无文章。"), "有文章时不显示空状态");
check(!index.includes("暂无已发布文章"), "空状态不再解释发布条件");
check(index.includes("高提及率的盲区：从一组 95%+ 的 GEO 监测样本说起"), "首页文章列表露出标题");
check(index.includes('href="/posts/high-mention-rate-blind-spot/"'), "首页文章链接是站点根路径");
check(index.includes("提及升了，首选和份额却未必"), "首页列出新文章");
check(index.includes('href="/posts/mention-rose-preference-share-may-not/"'), "首页链接到新文章");
{
  const roseAt = index.indexOf("/posts/mention-rose-preference-share-may-not/");
  const olderAt = index.indexOf("/posts/high-mention-rate-blind-spot/");
  check(roseAt !== -1 && olderAt !== -1 && roseAt < olderAt, "首页按日期把新文章排在前面");
}
check(index.includes("排在第一，还不等于被推荐"), "首页列出首位与首选文章");
check(index.includes('href="/posts/ranking-first-is-not-recommended/"'), "首页链接到首位与首选文章");
{
  const rankAt = index.indexOf("/posts/ranking-first-is-not-recommended/");
  const roseAt = index.indexOf("/posts/mention-rose-preference-share-may-not/");
  check(rankAt !== -1 && roseAt !== -1 && rankAt < roseAt, "首页按日期把 12 月 3 日文章排在 11 月 30 日文章之前");
}
check(index.includes("构建可检验的 GEO 意图空间：从信号准入到基线锁定"), "首页列出意图空间文章");
check(index.includes('href="/posts/define-verifiable-geo-intent-space/"'), "首页链接到意图空间文章");
{
  const intentAt = index.indexOf("/posts/define-verifiable-geo-intent-space/");
  const rankAt = index.indexOf("/posts/ranking-first-is-not-recommended/");
  check(intentAt !== -1 && rankAt !== -1 && intentAt < rankAt, "首页按日期把 12 月 5 日文章排在 12 月 3 日文章之前");
}
check(index.includes("零提及的四种来源：GEO 可见度归因与排障协议"), "首页列出零提及归因文章");
check(index.includes('href="/posts/diagnosing-zero-mention-in-geo/"'), "首页链接到零提及归因文章");
{
  const zeroAt = index.indexOf("/posts/diagnosing-zero-mention-in-geo/");
  const intentAt = index.indexOf("/posts/define-verifiable-geo-intent-space/");
  check(zeroAt !== -1 && intentAt !== -1 && zeroAt < intentAt, "首页按日期把 12 月 8 日文章排在 12 月 5 日文章之前");
}
check(index.includes("日间品牌名单洗牌：引用链接更替与名单重合度的平台差异"), "首页列出日间品牌名单洗牌文章");
check(index.includes('href="/posts/adjacent-day-brand-list-citation-turnover/"'), "首页链接到日间品牌名单洗牌文章");
{
  const turnoverAt = index.indexOf("/posts/adjacent-day-brand-list-citation-turnover/");
  const zeroAt = index.indexOf("/posts/diagnosing-zero-mention-in-geo/");
  check(turnoverAt !== -1 && zeroAt !== -1 && turnoverAt < zeroAt, "首页按日期把 12 月 21 日文章排在 12 月 8 日文章之前");
}
check(index.includes("收紧正面判定后，为何部分未见负面会被判为中性"), "首页列出情感判定文章");
check(index.includes('href="/posts/tightening-positive-sentiment-misses-unseen-negatives/"'), "首页链接到情感判定文章");
{
  const sentimentAt = index.indexOf("/posts/tightening-positive-sentiment-misses-unseen-negatives/");
  const turnoverAt = index.indexOf("/posts/adjacent-day-brand-list-citation-turnover/");
  check(sentimentAt !== -1 && turnoverAt !== -1 && sentimentAt < turnoverAt, "首页按日期把 12 月 23 日文章排在 12 月 21 日文章之前");
}
check(index.includes("多平台可见度是单维梯子还是碎片化索引：Rasch 模型检验与预算分配"), "首页列出 Rasch 模型文章");
check(index.includes('href="/posts/multi-platform-visibility-ladder-or-fragmented-index/"'), "首页链接到 Rasch 模型文章");
{
  const raschAt = index.indexOf("/posts/multi-platform-visibility-ladder-or-fragmented-index/");
  const sentimentAt = index.indexOf("/posts/tightening-positive-sentiment-misses-unseen-negatives/");
  check(raschAt !== -1 && sentimentAt !== -1 && raschAt < sentimentAt, "首页按日期把 12 月 29 日文章排在 12 月 23 日文章之前");
}
check(!index.includes('class="article-footer"'), "首页不用文章页脚");
check(!index.includes("本文由"), "首页不出现文章落款");
check(!index.includes("文稿仓库"), "页面没有文稿仓库入口");
check(!index.includes("github.com/Essight/essight.github.io"), "首页不链向文稿仓库");
check(!index.includes("GitHub Actions"), "首页不提自动构建");
check(!index.includes("Pull Request"), "首页不提 Pull Request");
check(!index.includes("审核"), "首页不提审核流程");
check(!method.includes("不是测量结果"), "序幕不再声明图形不是测量结果");
check(!method.includes("由固定规则绘成"), "序幕不再解释绘图规则");
check(!method.includes("向下滚动"), "序幕不再提示如何换幕");
check(!method.includes("不是任何模型"), "拓扑不再自证不是嵌入");
check(!method.includes("没有样本"), "区间不再声明没有样本");
check(!method.includes("不是一次实验的结果"), "证据链不再声明不是实验结果");
check(index.includes("应当能被观察、被判断"), "首页保留主副句");
check(method.includes("应当能被观察、被判断"), "方法页序幕保留主副句");
check(index.includes('href="/feed.xml">订阅</a>'), "页脚保留订阅");
check(
  index.includes('href="https://essight.cn/" target="_blank" rel="noopener noreferrer">萃见官网</a>'),
  "首页页脚包含萃见官网外链",
);
check(
  method.includes('href="https://essight.cn/" target="_blank" rel="noopener noreferrer">萃见官网</a>'),
  "方法页页脚包含萃见官网外链",
);
check(!notFound.includes("文稿仓库"), "404 没有文稿仓库入口");
check(!notFound.includes("这个地址没有对应的文章或页面"), "404 不再重复说明");
check(notFound.includes('data-exhibit="lost"'), "404 使用失落一幕");
check(method.includes('data-exhibit="method"'), "方法页使用展演壳");
check(method.includes('class="hud-articles" href="/">文章</a>'), "方法页顶栏提供返回文章列表入口");
check(method.includes('id="chain"'), "方法页有证据链一幕");
for (const id of ["overture", "signal", "topology", "judgment", "interval", "chain", "outro"]) {
  check(method.includes(`id="${id}"`), `方法页有 ${id} 一幕`);
}
check(method.includes('<span class="sr-only">近与远，都要被观察</span>'), "逐字动画的标题保留完整文本给读屏");
check(method.includes('class="split" aria-hidden="true"'), "逐字拆分的标题对读屏隐藏");
check(!/<span class="ch"[^>]*>[，。、]/.test(method), "标点不会单独成为一行的行首");
check(method.includes("GEO · 数据科学 · 实践"), "方法页序幕写明栏目方向");
check(method.includes('class="wm-dot"'), "方法页英文名保留品牌金点");

const csp = method.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? "";
const bootScripts = [...method.matchAll(/<script>([^<]*)<\/script>/g)].map((match) => match[1]);
check(bootScripts.length === 1, "方法页只有一段内联启动脚本");
check(
  bootScripts.every((code) => csp.includes(`'sha256-${createHash("sha256").update(code).digest("base64")}'`)),
  "内联启动脚本的哈希写入了脚本策略",
);
check(csp.includes("script-src 'self' 'sha256-") && !/script-src[^;]*unsafe-inline/.test(csp), "脚本策略不放开 unsafe-inline");
check(!csp.includes("frame-ancestors"), "meta 中不写会被忽略的 frame-ancestors");
const homeCsp = index.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? "";
check(homeCsp.includes("script-src 'self'") && !/script-src[^;]*unsafe-inline/.test(homeCsp), "首页脚本策略只允许同源与结构化数据哈希");
check(method.includes("Observation"), "证据链保留 Observation");
check(method.includes("完整日 L1"), "证据链保留完整日 L1");
check(method.includes("Snapshot"), "证据链保留 Snapshot");
check(index.includes("/posts/high-mention-rate-blind-spot/"), "首页链到正式文章");
check(Boolean(exhibitHref) && fs.existsSync(path.join(real.outDir, exhibitHref.slice(1))), "方法页使用带内容指纹的站内脚本");
check(method.includes("script-src 'self'"), "方法页脚本策略允许同源脚本");
const exhibit = exhibitHref ? fs.readFileSync(path.join(real.outDir, exhibitHref.slice(1)), "utf8") : "";
check(!/https?:\/\//.test(exhibit), "展演脚本不引用外部地址");
check(exhibit.includes("prefers-reduced-motion"), "展演脚本尊重减少动态效果");
check(exhibit.includes('getContext("webgl2"'), "展演脚本使用 WebGL2 绘制");
check(exhibit.includes("no-gl"), "没有 WebGL2 时保留静态背景");
check(exhibit.includes("window.__essight"), "展演脚本向启动脚本报到");
check(!/\beval\(|new Function\(/.test(exhibit), "展演脚本不动态执行代码");
check(css.includes("@view-transition"), "页面之间有视图过渡");
check(css.includes("animation-timeline: scroll(root block)"), "文章阅读进度只用 CSS");
check(css.includes("prefers-reduced-motion"), "样式尊重减少动态效果");
check(notFound.includes(`src="${exhibitHref}"`), "404 使用同一套站内脚本");
check(Boolean(cssHref) && css.includes(".compare-fill"), "首页引用带内容指纹且包含对照图的样式");
check(!index.includes('href="/assets/site.css"'), "首页不引用会命中旧缓存的样式地址");
check(index.includes('href="/assets/katex/katex.min.css"'), "首页引用 KaTeX 样式");
check(index.includes('lang="zh-CN"'), "页面语言为简体中文");
check(notFound.includes("未找到该页面"), "404 页面存在");
check(notFound.includes('content="noindex"'), "404 不被索引");
check(sitemap.includes("<loc>https://essight.github.io/</loc>"), "站点地图包含首页");
check(sitemap.includes("<loc>https://essight.github.io/method/</loc>"), "站点地图包含方法页");
check(sitemap.includes("https://essight.github.io/posts/high-mention-rate-blind-spot/"), "站点地图包含文章");
check(sitemap.includes("https://essight.github.io/posts/mention-rose-preference-share-may-not/"), "站点地图包含新文章");
check(sitemap.includes("https://essight.github.io/posts/ranking-first-is-not-recommended/"), "站点地图包含首位与首选文章");
check(sitemap.includes("https://essight.github.io/posts/define-verifiable-geo-intent-space/"), "站点地图包含意图空间文章");
check(sitemap.includes("https://essight.github.io/posts/diagnosing-zero-mention-in-geo/"), "站点地图包含零提及归因文章");
check(sitemap.includes("https://essight.github.io/posts/adjacent-day-brand-list-citation-turnover/"), "站点地图包含日间品牌名单洗牌文章");
check(sitemap.includes("https://essight.github.io/posts/tightening-positive-sentiment-misses-unseen-negatives/"), "站点地图包含情感判定文章");
check(sitemap.includes("https://essight.github.io/posts/multi-platform-visibility-ladder-or-fragmented-index/"), "站点地图包含 Rasch 模型文章");
check(feed.includes("<item>"), "订阅源包含文章");
check(feed.includes("高提及率的盲区：从一组 95%+ 的 GEO 监测样本说起"), "订阅源使用文章标题");
check(feed.includes("提及升了，首选和份额却未必"), "订阅源包含新文章");
check(feed.includes("排在第一，还不等于被推荐"), "订阅源包含首位与首选文章");
check(feed.includes("构建可检验的 GEO 意图空间：从信号准入到基线锁定"), "订阅源包含意图空间文章");
check(feed.includes("零提及的四种来源：GEO 可见度归因与排障协议"), "订阅源包含零提及归因文章");
check(feed.includes("日间品牌名单洗牌：引用链接更替与名单重合度的平台差异"), "订阅源包含日间品牌名单洗牌文章");
check(feed.includes("收紧正面判定后，为何部分未见负面会被判为中性"), "订阅源包含情感判定文章");
check(feed.includes("多平台可见度是单维梯子还是碎片化索引：Rasch 模型检验与预算分配"), "订阅源包含 Rasch 模型文章");

const siteVerificationName = "google4fad2d2f12275260.html";
const siteVerificationPath = path.join(real.outDir, siteVerificationName);
const siteVerification = fs.existsSync(siteVerificationPath) ? fs.readFileSync(siteVerificationPath, "utf8") : "";
check(
  siteVerification === "google-site-verification: google4fad2d2f12275260.html\n",
  "构建产物根目录存在内容精确一致的 Google Search Console 验证文件",
);
check(!index.includes(siteVerificationName), "首页文章列表不包含验证文件");
check(!sitemap.includes(siteVerificationName), "站点地图不包含验证文件");
check(!feed.includes(siteVerificationName), "订阅源不包含验证文件");

const published = fs.readFileSync(
  path.join(real.outDir, "posts", "high-mention-rate-blind-spot", "index.html"),
  "utf8",
);
const publishedHead = published.slice(published.indexOf('class="article-head"'), published.indexOf('class="prose"'));
check(published.includes('href="https://essight.github.io/posts/high-mention-rate-blind-spot/"'), "文章规范地址在 Pages 根路径下");
check(published.includes(`href="${cssHref}"`), "文章页样式是站点根路径上的指纹文件");
check(!published.includes('href="/assets/site.css"'), "文章页不引用会命中旧缓存的样式地址");
check(publishedHead.includes('<time datetime="2026-11-27">2026-11-27</time>'), "文章顶部是发布日期");
check(publishedHead.includes("品牌 A（匿名）· 两个完整七日窗 · 6 平台等权 · 每窗 294 条有效样本"), "文章顶部有数据口径");
check(!publishedHead.includes("Essight Tech Team"), "文章顶部不重复作者");
check(!publishedHead.includes("萃见札记"), "文章顶部不重复专栏名");
check(!publishedHead.includes("Essight Notes"), "文章顶部不重复英文专栏名");
check(!publishedHead.includes("约 "), "文章顶部不放阅读时长");
{
  let cursor = publishedHead.indexOf('class="tags"');
  for (const tag of ["GEO", "指标设计", "AI 搜索评测", "实证分析"]) {
    const at = publishedHead.indexOf(`>${tag}</li>`, cursor);
    check(at > cursor, `文章标签顺序包含 ${tag}`);
    cursor = at;
  }
}
{
  const articleDir = path.join(real.outDir, "posts");
  const articleSlugs = fs
    .readdirSync(articleDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  check(articleSlugs.length === real.posts && articleSlugs.length > 0, "每篇文章都生成了页面");
  const expectedAuthor = JSON.stringify({ "@type": "Organization", name: "Essight Tech Team" });
  for (const slug of articleSlugs) {
    const html = fs.readFileSync(path.join(articleDir, slug, "index.html"), "utf8");
    const parsed = readArticleJsonLd(html);
    check(!parsed.error, `${slug} 的 application/ld+json 是合法 JSON${parsed.error ? `（${parsed.error}）` : ""}`);
    check(
      JSON.stringify(parsed.data?.author) === expectedAuthor,
      `${slug} 的 author 为 {"@type":"Organization","name":"Essight Tech Team"}`,
    );
  }
}
for (const piece of [
  "97.96%",
  "95.92%",
  "-2.04 pp",
  "26.53%",
  "29.25%",
  "+2.72 pp",
  "28.28%",
  "37.97%",
  "+9.69 pp",
  "17.51%",
  "17.40%",
  "-0.11 pp",
  "91.84%",
  "77.55%",
  "+24.06 个百分点",
  "+12.24 个百分点",
  "12.24 个百分点",
  "5.63 到 5.53",
  "83.3%",
  "90.5%",
  "38 至 49 条",
  "39.6",
  "20.8",
  "32.7",
  "40.8",
  "22.4",
  "13.3",
  "45.8",
  "44.9",
  "20.4",
  "53.1",
  "34.7",
  "28.9",
  "98.0",
  "100.0",
  "91.8",
  "77.6",
]) {
  check(published.includes(piece), `保留审定数字 ${piece}`);
}
{
  const chartAt = published.indexOf('class="compare"');
  const chart = published.slice(chartAt, chartAt + 12000);
  let last = -1;
  for (const name of ["豆包", "Kimi", "DeepSeek", "千问", "元宝", "文心一言"]) {
    const at = chart.indexOf(name);
    check(at > last, `对照图平台顺序包含 ${name}`);
    last = at;
  }
}
check(published.includes('id="compare-1-err" checked'), "对照图默认展示 ERR");
check(!published.includes('id="compare-1-mr" checked'), "提及率不是默认项");
check(published.includes("各平台首选推荐率（ERR）前窗与主窗对照。Kimi、千问与元宝拉升明显，DeepSeek 同期反向回落。"), "保留 ERR 图注");
check(published.includes("各平台提及率（MR）前窗与主窗对照。其余五平台几乎满格，整窗 MR 下降几乎全部来自文心一言。"), "保留 MR 图注");
check(published.includes("ESSIGHT NOTES · 萃见札记"), "文章页脚有眉标");
check(
  published.includes("萃见智能（Essight）专注于生成式搜索（GEO）监测与数据分析。本文由 Essight Tech Team 撰写。"),
  "文章页脚有统一署名",
);
check(
  published.includes('href="https://essight.cn/" target="_blank" rel="noopener noreferrer">访问萃见官网'),
  "文章文末署名包含萃见官网外链",
);
check(published.includes('class="article-footer"'), "文章页使用文末署名");
check(published.indexOf('class="article-footer"') < published.indexOf('class="site-footer"'), "文末署名在站点页脚之前");
check(published.includes('class="site-footer"'), "文章页保留站点页脚");
check(published.includes('href="/feed.xml">订阅</a>'), "文章页站点页脚保留订阅");
check(!published.includes("emblem-hero"), "文章页标题区没有装饰图形");
check(!published.includes("文稿仓库"), "文章页没有文稿仓库入口");
check(!published.includes("github.com/Essight"), "文章页不链向文稿仓库");
check(!published.includes("GitHub Actions"), "文章页不提自动构建");
check(!published.includes("Pull Request"), "文章页不提 Pull Request");
check(!/<\s*script(?![^>]*type="application\/ld\+json")/i.test(published), "文章页没有可执行脚本");
check(published.includes("https://doi.org/10.1037/h0040957"), "参考文献保留 DOI");

const rose = fs.readFileSync(
  path.join(real.outDir, "posts", "mention-rose-preference-share-may-not", "index.html"),
  "utf8",
);
const roseHead = rose.slice(rose.indexOf('class="article-head"'), rose.indexOf('class="prose"'));
check(rose.includes('href="https://essight.github.io/posts/mention-rose-preference-share-may-not/"'), "新文章规范地址在 Pages 根路径下");
check(roseHead.includes('<time datetime="2026-11-30">2026-11-30</time>'), "新文章顶部是发布日期");
check(roseHead.includes("某媒体广告资源类品牌（匿名）· 2026 年 11 月 21 日至 29 日 · 对照窗 11 月 14 日至 20 日 · 发现与推荐监测题 14 道 · 6 平台等权"), "新文章顶部保留匿名口径");
check(!roseHead.includes("Essight Tech Team"), "新文章标题区没有作者署名");
check(!roseHead.includes("撰写"), "新文章标题区没有撰写署名");
{
  let cursor = roseHead.indexOf('class="tags"');
  for (const tag of ["提及率", "首选推荐率", "答案份额", "等权宏观"]) {
    const at = roseHead.indexOf(`>${tag}</li>`, cursor);
    check(at > cursor, `新文章标签顺序包含 ${tag}`);
    cursor = at;
  }
}
for (const piece of [
  "57.3%",
  "34.2%",
  "9.1%",
  "15.8%",
  "53.17%（67/126）",
  "16.28%（7/43）",
  "0.86%（1/116）",
  "21.0%",
  "24.5%",
  "63.1%",
  "72.4%",
  "18.7%",
  "38.1%",
  "37.4%",
  "10.0%",
  "4.7%",
  "16.0%",
  "17.6%",
  "57.1% → 50.0%",
  "100% → 100%",
  "46.7% → 36.8%",
  "7.7% → 16.4%",
  "431",
  "3100",
  "13.9%",
]) {
  check(rose.includes(piece), `新文章保留审定数字 ${piece}`);
}
check(rose.includes("我们抽检了 11 月 21 日至 27 日文心一言的 34 条已提及样本"), "34 条抽检停在 11 月 27 日");
check(rose.includes("文心一言的 34 条样本，是 11 月 21 日至 27 日的抽检。"), "方法写明 34 条样本是 11 月 21 日至 27 日的抽检");
check(rose.includes("接下来可以怎么验证"), "新文章写出接下来可以怎么验证");
check(!rose.includes("观测限度"), "正文不再写观测限度");
check(!rose.includes("不能把 11 月 29 日的高提及写成改写生效"), "不再把 11 月 29 日高提及写成改写生效");
check(!rose.includes("不要把这段说明"), "散点与折线的实现说明没有留在正文");
check(!rose.includes("不要把这句实现说明"), "对照图实现说明没有留在正文");
check(!rose.includes("地铁"), "新文章不出现地铁");
check(!rose.includes("扫地机器人"), "新文章不串入另一篇的客户");
check((rose.match(/katex-display/g) || []).length === 5, "新文章五则公式都由 KaTeX 渲染");
check(!rose.includes("$$"), "新文章不再留下原始公式定界符");
check(rose.includes('id="compare-1-mr" checked'), "新文章对照图默认展示提及率");
check(!rose.includes('id="compare-1-sov" checked'), "新文章答案份额不是默认项");
check(rose.includes('style="--v:57.1"') && rose.includes('style="--v:100.0"') && rose.includes('style="--v:7.7"'), "对照图保留一位小数");
{
  const chartAt = rose.indexOf('class="compare"');
  const chart = rose.slice(chartAt, chartAt + 12000);
  let last = -1;
  for (const name of ["豆包", "Kimi", "DeepSeek", "千问", "元宝", "文心一言"]) {
    const at = chart.indexOf(name);
    check(at > last, `新文章对照图平台顺序包含 ${name}`);
    last = at;
  }
}
check(rose.includes("横轴为提及率，纵轴为正式首选推荐率。纵轴上限设在 30%，以便读出接近于零的首选率。"), "散点图保留指定图注");
check(rose.includes("纵轴同为百分数，数值为官方等权宏观。"), "折线图保留指定图注");
check(rose.includes('class="plot plot-scatter"') && rose.includes('class="plot plot-line"'), "散点图与折线图都已生成");
{
  const labels = [...rose.matchAll(/class="plot-xlabel[^"]*"[^>]*>([^<]+)</g)].map((match) => match[1]);
  for (const day of ["11-21", "11-24", "11-26", "11-29"]) {
    check(labels.includes(day), `折线横轴标出 ${day}`);
  }
  for (const day of ["11-22", "11-23", "11-25", "11-27", "11-28"]) {
    check(!labels.includes(day), `折线横轴不逐日标出 ${day}`);
    check(rose.includes(`>${day}<`), `折线数据表仍保留 ${day}`);
  }
}
check((rose.match(/class="article-footer"/g) || []).length === 1, "新文章列里的文末署名只有一处");
check(
  rose.includes("萃见智能（Essight）专注于生成式搜索（GEO）监测与数据分析。本文由 Essight Tech Team 撰写。"),
  "新文章使用模板文末署名",
);
check(rose.indexOf('class="article-footer"') < rose.indexOf('class="site-footer"'), "新文章文末署名在站点页脚之前");
check(!/<\s*script(?![^>]*type="application\/ld\+json")/i.test(rose), "新文章页没有可执行脚本");
check(rose.includes("https://doi.org/10.1111/j.2517-6161.1951.tb00088.x"), "新文章参考文献保留 DOI");
check(!rose.includes("emblem-hero"), "新文章标题区没有装饰图形");

const rank = fs.readFileSync(
  path.join(real.outDir, "posts", "ranking-first-is-not-recommended", "index.html"),
  "utf8",
);
const rankHead = rank.slice(rank.indexOf('class="article-head"'), rank.indexOf('class="prose"'));
check(rank.includes('href="https://essight.github.io/posts/ranking-first-is-not-recommended/"'), "首位与首选文章规范地址在 Pages 根路径下");
check(rankHead.includes('<time datetime="2026-12-03">2026-12-03</time>'), "首位与首选文章顶部是发布日期");
check(
  rankHead.includes("某媒体广告资源类品牌（匿名）· 2026 年 11 月 21 日至 30 日 · 发现与推荐监测题 14 道 · 6 平台等权"),
  "首位与首选文章顶部保留匿名口径",
);
check(!rankHead.includes("Essight Tech Team"), "首位与首选文章标题区没有作者署名");
check(!rankHead.includes("撰写"), "首位与首选文章标题区没有撰写署名");
{
  let cursor = rankHead.indexOf('class="tags"');
  for (const tag of ["首位提及率", "首选推荐率", "生成式搜索"]) {
    const at = rankHead.indexOf(`>${tag}</li>`, cursor);
    check(at > cursor, `首位与首选文章标签顺序包含 ${tag}`);
    cursor = at;
  }
}
for (const piece of [
  "57.9%",
  "34.9%",
  "9.6%",
  "16.0%",
  "67.1%（94/140）",
  "0.8%（1/130）",
  "32.98%",
  "57.96%",
  "63/109 = 57.80%",
  "33.6%（47/140）",
  "3.9%（3/76）",
  "78.9%（60/76）",
  "24.3%（34/140）",
  "13.2%（7/53）",
  "60.4%（32/53）",
  "22.1%（31/140）",
  "17.2%（10/58）",
  "67.2%（39/58）",
  "18.4%（16/87）",
  "59.8%（52/87）",
  "3.8%（3/80）",
  "73.8%（59/80）",
  "87.7%（114/130）",
  "11.5%",
  "40/484（8.26%）",
  "484/3428（14.12%）",
  "292/835（34.97%）",
]) {
  check(rank.includes(piece), `首位与首选文章保留审定数字 ${piece}`);
}
check(rank.includes(">34.2%</td>"), "千问首位提及率保留题目等权、不附计数");
check(rank.includes(">28.3%</td>"), "元宝首位提及率保留题目等权、不附计数");
check(rank.includes("各平台首位提及率与首选推荐率，刻度 0% 到 100%。"), "首位与首选对照图保留指定图注");
check(rank.includes('class="compare is-single"'), "首位与首选对照图只有一组指标");
for (const value of ["33.6", "24.3", "22.1", "34.2", "28.3", "67.1", "3.9", "13.2", "17.2", "18.4", "3.8", "0.8"]) {
  check(rank.includes(`style="--v:${value}"`), `首位与首选对照图保留刻度值 ${value}`);
}
{
  const chartAt = rank.indexOf('class="compare');
  const chart = rank.slice(chartAt, chartAt + 12000);
  let last = -1;
  for (const name of ["豆包", "Kimi", "DeepSeek", "千问", "元宝", "文心一言"]) {
    const at = chart.indexOf(name);
    check(at > last, `首位与首选对照图平台顺序包含 ${name}`);
    last = at;
  }
}
check((rank.match(/katex-display/g) || []).length === 4, "首位与首选文章四则公式都由 KaTeX 渲染");
check(!rank.includes("$$"), "首位与首选文章不再留下原始公式定界符");
check(!rank.includes("地铁"), "首位与首选文章不出现地铁");
check(!rank.includes("扫地机器人"), "首位与首选文章不串入另一篇的客户");
{
  const prose = rank.slice(rank.indexOf('class="prose"'), rank.indexOf('id="references-heading"'));
  check(!prose.includes("参考文献"), "首位与首选正文没有另写参考文献");
  check(!prose.includes("本文由"), "首位与首选正文没有另写文末署名");
}
check((rank.match(/id="references-heading"/g) || []).length === 1, "首位与首选参考文献只由模板生成一处");
check(rank.includes("https://arxiv.org/abs/2607.14035"), "首位与首选参考文献保留 arXiv 链接");
check((rank.match(/class="article-footer"/g) || []).length === 1, "首位与首选文章文末署名只有一处");
check(
  rank.includes("萃见智能（Essight）专注于生成式搜索（GEO）监测与数据分析。本文由 Essight Tech Team 撰写。"),
  "首位与首选文章使用模板文末署名",
);
check(rank.indexOf('class="article-footer"') < rank.indexOf('class="site-footer"'), "首位与首选文章文末署名在站点页脚之前");
check(!/<\s*script(?![^>]*type="application\/ld\+json")/i.test(rank), "首位与首选文章页没有可执行脚本");
check(!rank.includes("emblem-hero"), "首位与首选文章标题区没有装饰图形");

const intent = fs.readFileSync(
  path.join(real.outDir, "posts", "define-verifiable-geo-intent-space", "index.html"),
  "utf8",
);
const intentHead = intent.slice(intent.indexOf('class="article-head"'), intent.indexOf('class="prose"'));
check(intent.includes('href="https://essight.github.io/posts/define-verifiable-geo-intent-space/"'), "意图空间文章规范地址在 Pages 根路径下");
check(intentHead.includes('<time datetime="2026-12-05">2026-12-05</time>'), "意图空间文章顶部是发布日期");
check(!intentHead.includes('class="scope"'), "纯方法论文章顶部不显示数据口径");
check(!intent.includes("平台 B"), "意图空间文章不保留个案代号");
check(!intentHead.includes("Essight Tech Team"), "意图空间文章标题区没有作者署名");
check(!intentHead.includes("撰写"), "意图空间文章标题区没有撰写署名");
{
  let cursor = intentHead.indexOf('class="tags"');
  for (const tag of ["GEO", "意图建模", "提示词设计", "指标设计"]) {
    const at = intentHead.indexOf(`>${tag}</li>`, cursor);
    check(at > cursor, `意图空间文章标签顺序包含 ${tag}`);
    cursor = at;
  }
}
check(intent.includes('class="katex"'), "意图空间文章行内公式由 KaTeX 渲染");
check(!intent.includes("钢"), "意图空间文章不出现钢铁商品字样");
check(!intent.includes("不锈"), "意图空间文章不出现不锈钢字样");
check(!intent.includes("扫地机器人"), "意图空间文章不串入其他文章客户");
{
  const prose = intent.slice(intent.indexOf('class="prose"'), intent.indexOf('id="references-heading"'));
  check(!prose.includes("参考文献"), "意图空间正文没有另写参考文献");
  check(!prose.includes("本文由"), "意图空间正文没有另写文末署名");
}
check((intent.match(/id="references-heading"/g) || []).length === 1, "意图空间参考文献只由模板生成一处");
check(intent.includes("https://doi.org/10.1145/792550.792552"), "意图空间参考文献保留 Broder DOI");
check(intent.includes("https://doi.org/10.1177/001316446002000104"), "意图空间参考文献保留 Cohen DOI");
check((intent.match(/class="article-footer"/g) || []).length === 1, "意图空间文章文末署名只有一处");
check(
  intent.includes("萃见智能（Essight）专注于生成式搜索（GEO）监测与数据分析。本文由 Essight Tech Team 撰写。"),
  "意图空间文章使用模板文末署名",
);
check(intent.indexOf('class="article-footer"') < intent.indexOf('class="site-footer"'), "意图空间文章文末署名在站点页脚之前");
check(!/<\s*script(?![^>]*type="application\/ld\+json")/i.test(intent), "意图空间文章页没有可执行脚本");
check(!intent.includes("emblem-hero"), "意图空间文章标题区没有装饰图形");

const zeroMention = fs.readFileSync(
  path.join(real.outDir, "posts", "diagnosing-zero-mention-in-geo", "index.html"),
  "utf8",
);
const zeroHead = zeroMention.slice(zeroMention.indexOf('class="article-head"'), zeroMention.indexOf('class="prose"'));
check(zeroMention.includes('href="https://essight.github.io/posts/diagnosing-zero-mention-in-geo/"'), "零提及归因文章规范地址在 Pages 根路径下");
check(zeroHead.includes('<time datetime="2026-12-08">2026-12-08</time>'), "零提及归因文章顶部是发布日期");
check(!zeroHead.includes('class="scope"'), "零提及归因文章顶部不显示数据口径");
check(!zeroHead.includes("Essight Tech Team"), "零提及归因文章标题区没有作者署名");
check(!zeroHead.includes("撰写"), "零提及归因文章标题区没有撰写署名");
{
  let cursor = zeroHead.indexOf('class="tags"');
  for (const tag of ["GEO", "零提及归因", "可见度诊断", "实证分析"]) {
    const at = zeroHead.indexOf(`>${tag}</li>`, cursor);
    check(at > cursor, `零提及归因文章标签顺序包含 ${tag}`);
    cursor = at;
  }
}
check((zeroMention.match(/class="compare is-single"/g) || []).length === 2, "零提及归因文章包含两张原生对照图");
for (const piece of [
  "31.3%（169/540）",
  "99 个单元（55.0%）",
  "79 个（79.8%）",
  "20 个单元（20.2%）",
  "50 个单元（27.8%）",
  "25 次（0.75%）",
  "40.3%（58/144）",
  "28.0%（111/396）",
  "54.2%（13/24）",
  "10.6%（7/66）",
  "34.82%",
  "34.16%",
  "8.22%",
  "11.50%",
  "23.84%",
  'style="--v:15.25"',
]) {
  check(zeroMention.includes(piece), `零提及归因文章保留审定数字 ${piece}`);
}
check(zeroMention.includes('class="katex"'), "零提及归因文章行内公式由 KaTeX 渲染");
check(!zeroMention.includes("钢"), "零提及归因文章不出现钢铁商品字样");
check(!zeroMention.includes("不锈"), "零提及归因文章不出现不锈钢字样");
check(!zeroMention.includes("平台 B"), "零提及归因文章不保留个案代号");
check(!zeroMention.includes("扫地机器人"), "零提及归因文章不串入其他文章客户");
{
  const prose = zeroMention.slice(zeroMention.indexOf('class="prose"'), zeroMention.indexOf('id="references-heading"'));
  check(!prose.includes("参考文献"), "零提及归因正文没有另写参考文献");
  check(!prose.includes("本文由"), "零提及归因正文没有另写文末署名");
}
check((zeroMention.match(/id="references-heading"/g) || []).length === 1, "零提及归因参考文献只由模板生成一处");
check(zeroMention.includes("https://arxiv.org/abs/2005.11401"), "零提及归因参考文献保留 Lewis arXiv 链接");
check(zeroMention.includes("https://doi.org/10.1145/3637528.3671900"), "零提及归因参考文献保留 Aggarwal DOI");
check(zeroMention.includes("https://vercel.com/blog/the-rise-of-the-ai-crawler"), "零提及归因参考文献保留 Vercel 爬虫遥测链接");
check(
  zeroMention.includes("https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics"),
  "零提及归因参考文献保留 Google Search Central JS SEO 链接",
);
check((zeroMention.match(/class="article-footer"/g) || []).length === 1, "零提及归因文章文末署名只有一处");
check(
  zeroMention.includes("萃见智能（Essight）专注于生成式搜索（GEO）监测与数据分析。本文由 Essight Tech Team 撰写。"),
  "零提及归因文章使用模板文末署名",
);
check(zeroMention.indexOf('class="article-footer"') < zeroMention.indexOf('class="site-footer"'), "零提及归因文章文末署名在站点页脚之前");
check(!/<\s*script(?![^>]*type="application\/ld\+json")/i.test(zeroMention), "零提及归因文章页没有可执行脚本");
check(!zeroMention.includes("emblem-hero"), "零提及归因文章标题区没有装饰图形");

const turnover = fs.readFileSync(
  path.join(real.outDir, "posts", "adjacent-day-brand-list-citation-turnover", "index.html"),
  "utf8",
);
const turnoverHead = turnover.slice(turnover.indexOf('class="article-head"'), turnover.indexOf('class="prose"'));
check(
  turnover.includes('href="https://essight.github.io/posts/adjacent-day-brand-list-citation-turnover/"'),
  "日间品牌名单洗牌文章规范地址在 Pages 根路径下",
);
check(turnoverHead.includes('<time datetime="2026-12-21">2026-12-21</time>'), "日间品牌名单洗牌文章顶部是发布日期");
check(!turnoverHead.includes('class="scope"'), "日间品牌名单洗牌文章顶部不显示数据口径");
check(!turnoverHead.includes("Essight Tech Team"), "日间品牌名单洗牌文章标题区没有作者署名");
check(!turnoverHead.includes("撰写"), "日间品牌名单洗牌文章标题区没有撰写署名");
{
  let cursor = turnoverHead.indexOf('class="tags"');
  for (const tag of ["GEO", "品牌名单", "引用链接", "Jaccard", "平台差异"]) {
    const at = turnoverHead.indexOf(`>${tag}</li>`, cursor);
    check(at > cursor, `日间品牌名单洗牌文章标签顺序包含 ${tag}`);
    cursor = at;
  }
}
check((turnover.match(/class="compare is-single"/g) || []).length === 1, "日间品牌名单洗牌文章包含一张原生对照图");
for (const piece of [
  "0.685",
  "0.667",
  "0.549",
  "0.177",
  "0.125（80）",
  "0.551（39）",
  "0.654（34）",
  "0.511（34）",
  "0.253（114）",
  "0.747",
  "0.778（7/9）",
  'style="--v:0.654"',
]) {
  check(turnover.includes(piece), `日间品牌名单洗牌文章保留审定数字 ${piece}`);
}
check(turnover.includes('class="katex-display"'), "日间品牌名单洗牌文章块级公式由 KaTeX 渲染");
check((turnover.match(/class="table-wrap"/g) || []).length === 2, "日间品牌名单洗牌文章包含两张表格");
{
  const prose = turnover.slice(turnover.indexOf('class="prose"'), turnover.indexOf('class="article-footer"'));
  check(!prose.includes("本文由"), "日间品牌名单洗牌正文没有另写文末署名");
}
check((turnover.match(/class="article-footer"/g) || []).length === 1, "日间品牌名单洗牌文章文末署名只有一处");
check(
  turnover.includes("萃见智能（Essight）专注于生成式搜索（GEO）监测与数据分析。本文由 Essight Tech Team 撰写。"),
  "日间品牌名单洗牌文章使用模板文末署名",
);
check(
  turnover.indexOf('class="article-footer"') < turnover.indexOf('class="site-footer"'),
  "日间品牌名单洗牌文章文末署名在站点页脚之前",
);
check(!/<\s*script(?![^>]*type="application\/ld\+json")/i.test(turnover), "日间品牌名单洗牌文章页没有可执行脚本");
check(!turnover.includes("emblem-hero"), "日间品牌名单洗牌文章标题区没有装饰图形");

const sentiment = fs.readFileSync(
  path.join(real.outDir, "posts", "tightening-positive-sentiment-misses-unseen-negatives", "index.html"),
  "utf8",
);
const sentimentHead = sentiment.slice(sentiment.indexOf('class="article-head"'), sentiment.indexOf('class="prose"'));
check(
  sentiment.includes('href="https://essight.github.io/posts/tightening-positive-sentiment-misses-unseen-negatives/"'),
  "情感判定文章规范地址在 Pages 根路径下",
);
check(sentimentHead.includes('<time datetime="2026-12-23">2026-12-23</time>'), "情感判定文章顶部是发布日期");
check(!sentimentHead.includes('class="scope"'), "情感判定文章顶部不显示数据口径");
check(!sentimentHead.includes("Essight Tech Team"), "情感判定文章标题区没有作者署名");
check(!sentimentHead.includes("撰写"), "情感判定文章标题区没有撰写署名");
{
  let cursor = sentimentHead.indexOf('class="tags"');
  for (const tag of ["GEO", "情感判定", "偏差校正", "样本量"]) {
    const at = sentimentHead.indexOf(`>${tag}</li>`, cursor);
    check(at > cursor, `情感判定文章标签顺序包含 ${tag}`);
    cursor = at;
  }
}
for (const piece of [
  "88.4%",
  "7.6%",
  "1.04%",
  "56.9%",
  "36.7%",
  "6.08%",
  "65.2%",
  "15.2%",
  "35.3%",
  "13.2%",
  "54.2%",
  "77.8%",
  "70.1%",
  "75.3%",
  "9/10（90.0%）→ 4/10（40.0%）",
  "7/9 → 7/9",
  "2.59%",
  "15.21%",
  "1.36%",
  "14.13%",
  "0.09%",
  "13.03%",
  "10.74%",
  "8.33%",
  "3.09%",
  "0.24%",
  "0.9896",
  "0.9392",
  "10.36%",
  "60.83%",
  "3.26%",
  "15.57%",
  "[0.63%, 6.91%]",
  "[6.12%, 29.88%]",
  "[0.00%, 6.44%]",
  "[3.42%, 27.00%]",
  "[12.2%, 73.8%]",
  "0.966",
  "288",
  "456",
  "45–48",
  "90–94",
  "100–104",
]) {
  check(sentiment.includes(piece), `情感判定文章保留审定数字 ${piece}`);
}
check(sentiment.includes('class="katex-display"'), "情感判定文章块级公式由 KaTeX 渲染");
check(sentiment.includes('class="katex"'), "情感判定文章行内公式由 KaTeX 渲染");
check(!sentiment.includes("$$"), "情感判定文章不再留下原始公式定界符");
check((sentiment.match(/class="table-wrap"/g) || []).length === 4, "情感判定文章包含四张表格");
check(!sentiment.includes('class="compare'), "情感判定文章保留表格，不改成对照图");
{
  const prose = sentiment.slice(sentiment.indexOf('class="prose"'), sentiment.indexOf('id="references-heading"'));
  check(!prose.includes("参考文献"), "情感判定正文没有另写参考文献");
  check(!prose.includes("本文由"), "情感判定正文没有另写文末署名");
  check(!prose.includes("标签："), "情感判定正文没有另写标签");
}
check((sentiment.match(/id="references-heading"/g) || []).length === 1, "情感判定参考文献只由模板生成一处");
check(sentiment.includes("https://arxiv.org/abs/2511.21140"), "情感判定参考文献保留 arXiv 链接");
check((sentiment.match(/class="article-footer"/g) || []).length === 1, "情感判定文章文末署名只有一处");
check(
  sentiment.includes("萃见智能（Essight）专注于生成式搜索（GEO）监测与数据分析。本文由 Essight Tech Team 撰写。"),
  "情感判定文章使用模板文末署名",
);
check(
  sentiment.indexOf('class="article-footer"') < sentiment.indexOf('class="site-footer"'),
  "情感判定文章文末署名在站点页脚之前",
);
check(!/<\s*script(?![^>]*type="application\/ld\+json")/i.test(sentiment), "情感判定文章页没有可执行脚本");
check(!sentiment.includes("emblem-hero"), "情感判定文章标题区没有装饰图形");

const rasch = fs.readFileSync(
  path.join(real.outDir, "posts", "multi-platform-visibility-ladder-or-fragmented-index", "index.html"),
  "utf8",
);
const raschHead = rasch.slice(rasch.indexOf('class="article-head"'), rasch.indexOf('class="prose"'));
check(
  rasch.includes('href="https://essight.github.io/posts/multi-platform-visibility-ladder-or-fragmented-index/"'),
  "Rasch 模型文章规范地址在 Pages 根路径下",
);
check(raschHead.includes('<time datetime="2026-12-29">2026-12-29</time>'), "Rasch 模型文章顶部是发布日期");
check(!raschHead.includes('class="scope"'), "Rasch 模型文章顶部不显示数据口径");
check(!raschHead.includes("Essight Tech Team"), "Rasch 模型文章标题区没有作者署名");
check(!raschHead.includes("撰写"), "Rasch 模型文章标题区没有撰写署名");
check(!raschHead.includes("萃见札记"), "Rasch 模型文章标题区不重复专栏名");
{
  let cursor = raschHead.indexOf('class="tags"');
  for (const tag of ["GEO监测", "Rasch模型", "多平台分析", "预算分配"]) {
    const at = raschHead.indexOf(`>${tag}</li>`, cursor);
    check(at > cursor, `Rasch 模型文章标签顺序包含 ${tag}`);
    cursor = at;
  }
}
check((rasch.match(/class="compare is-single has-labels"/g) || []).length === 1, "Rasch 模型文章包含一张带命中标注的对照图");
check(rasch.includes("某技术服务平台") && rasch.includes("某租车 SaaS 品牌"), "Rasch 模型对照图保留双品牌图例");
for (const piece of [
  "17/348（4.9%）",
  "12/348（3.4%）",
  "9/348（2.6%）",
  "39/348（11.2%）",
  "31/348（8.9%）",
  "86/348（24.7%）",
  "37/140（26.4%）",
  "11/140（7.9%）",
  "14/140（10.0%）",
  "15/140（10.7%）",
  "34/140（24.3%）",
  "5/140（3.6%）",
  'style="--v:4.9"',
  'style="--v:26.4"',
  'style="--v:24.7"',
  'style="--v:3.6"',
  "243.26",
  "207.73",
  "147.37",
  "162.68",
  "A1 · 平台合规与正规性选型",
  "A9 · 企业批量采购价格优势选型",
  "B1 · 多渠道接单与平台对接能力",
  "B8 · 延迟违章记录关联历史订单查询",
  "16/210",
  "9/144",
]) {
  check(rasch.includes(piece), `Rasch 模型文章保留审定数字 ${piece}`);
}
{
  const names = ["豆包", "Kimi", "DeepSeek", "千问", "元宝", "文心一言"];
  let last = rasch.indexOf('class="compare-plot"');
  for (const name of names) {
    const at = rasch.indexOf(`<div class="compare-name">${name}</div>`, last);
    check(at > last, `Rasch 模型对照图平台顺序包含 ${name}`);
    last = at;
  }
}
check((rasch.match(/katex-display/g) || []).length === 3, "Rasch 模型文章三则块级公式都由 KaTeX 渲染");
check(rasch.includes('class="katex"'), "Rasch 模型文章行内公式由 KaTeX 渲染");
check(!rasch.includes("$$"), "Rasch 模型文章不再留下原始公式定界符");
check(!rasch.includes("$p &lt; 0.001$") && !rasch.includes("$|z|$"), "Rasch 模型文章没有裸露的行内公式源码");
check((rasch.match(/class="table-wrap"/g) || []).length === 6, "Rasch 模型文章包含六张表格");
{
  const prose = rasch.slice(rasch.indexOf('class="prose"'), rasch.indexOf('class="article-footer"'));
  check(!prose.includes("本文由"), "Rasch 模型正文没有另写文末署名");
  check(!prose.includes("[CHART:"), "Rasch 模型正文没有留下图表占位符");
}
check((rasch.match(/class="article-footer"/g) || []).length === 1, "Rasch 模型文章文末署名只有一处");
check(
  rasch.includes("萃见智能（Essight）专注于生成式搜索（GEO）监测与数据分析。本文由 Essight Tech Team 撰写。"),
  "Rasch 模型文章使用模板文末署名",
);
check(
  rasch.indexOf('class="article-footer"') < rasch.indexOf('class="site-footer"'),
  "Rasch 模型文章文末署名在站点页脚之前",
);
check(!/<\s*script(?![^>]*type="application\/ld\+json")/i.test(rasch), "Rasch 模型文章页没有可执行脚本");
check(!rasch.includes("emblem-hero"), "Rasch 模型文章标题区没有装饰图形");
check(robots.includes("Sitemap: https://essight.github.io/sitemap.xml"), "robots 指向站点地图");
check(css.includes(".table-wrap"), "样式包含表格容器");
check(fs.existsSync(path.join(real.outDir, "assets", "favicon.svg")), "图标已输出");
check(fs.existsSync(path.join(real.outDir, ".nojekyll")), "输出包含 .nojekyll");

const fontMatch = katexCss.match(/url\(fonts\/([^)]+\.woff2)\)/);
check(Boolean(fontMatch), "KaTeX 样式引用 woff2 字体");
if (fontMatch) {
  check(
    fs.existsSync(path.join(real.outDir, "assets", "katex", "fonts", fontMatch[1])),
    "KaTeX 字体文件已复制",
  );
}
check(!katexCss.includes('format("truetype")'), "KaTeX 样式不再请求 ttf");

const inline = renderMarkdown("拟合优度 $R^2$ 与估计量 $\\beta$。");
check(inline.includes('class="katex"'), "行内公式渲染为 KaTeX");
check(inline.includes("拟合优度"), "行内公式保留中文");

const currency = renderMarkdown("费用为 $5 到 $10 美元。");
check(!currency.includes("katex"), "金额区间不当作公式");
check(currency.includes("$5"), "金额文本保留");

const spacedCompare = renderMarkdown("bootstrap $p < 0.001$，并按 $|z|$ 排列。");
check(spacedCompare.includes('class="katex"'), "带空格的比较式与绝对值行内公式由 KaTeX 渲染");
check(!spacedCompare.includes("$p"), "比较式不再留下美元定界符");
check(!spacedCompare.includes("$|z|$"), "绝对值不再留下美元定界符");

const display = renderMarkdown("$$\n\\\\hat{\\\\beta}=(X^{\\\\top}X)^{-1}X^{\\\\top}y\n$$\n");
check(display.includes("katex-display"), "块级公式使用 display 模式");

const paren = renderMarkdown("其中 \\(x\\) 为自变量。");
check(paren.includes('class="katex"'), "\\( \\) 行内公式可用");

const table = renderMarkdown("| 项 | 值 |\n| --- | ---: |\n| a | 1 |\n");
check(table.includes('<div class="table-wrap"><table>'), "表格包在可横向滚动的容器里");
check(table.includes('align="right"'), "表格保留右对齐");
check(table.includes("<td"), "表格包含单元格");

const code = renderMarkdown("```python\nimport math\n```\n");
check(code.includes("hljs-keyword"), "代码块按语言高亮");
check(code.includes("language-python"), "代码块标记语言");
check(code.includes("code-lang"), "代码块显示语言名");

const raw = renderMarkdown("<script>alert(1)</script>\n");
check(raw.includes("&lt;script&gt;"), "原始 HTML 被转义");
check(!/<\s*script\b/i.test(raw), "原始 HTML 不会变成脚本标签");

expectThrow(
  () => renderMarkdown("$$\n\\notacommand{x}\n$$\n"),
  /公式无法解析/,
  "非法公式会使渲染失败",
);

expectThrow(
  () => renderMarkdown("[链接](javascript:alert(1))\n"),
  /不允许的链接地址/,
  "拒绝 javascript 链接",
);

expectThrow(
  () => renderMarkdown("[^bad\"><]: 注入\n\n见脚注[^bad\"><]。\n"),
  /脚注标记/,
  "拒绝不安全的脚注标记",
);

const chart = renderMarkdown(`\`\`\`compare
categories:
  - 甲
  - 乙
windows:
  - 前窗
  - 主窗
default: mr
series:
  - id: err
    label: 首选推荐率 ERR
    caption: ERR 图注。
    values:
      - ["10.0", "20.0"]
      - ["30.0", "40.0"]
  - id: mr
    label: 提及率 MR
    caption: MR 图注。
    values:
      - ["98.0", "100.0"]
      - ["98.0", "77.6"]
\`\`\`
`);
check(chart.includes(">98.0<"), "对照图保留末尾的 0");
check(chart.includes(">100.0<"), "对照图保留 100.0");

const labeledChart = renderMarkdown(`\`\`\`compare
categories:
  - 甲
  - 乙
windows:
  - 品牌甲
  - 品牌乙
max: "100"
unit: "%"
default: mention
series:
  - id: mention
    label: 提及率
    caption: 标注命中次数。
    values:
      - ["4.9", "24.7"]
      - ["26.4", "3.6"]
    labels:
      - ["17/348（4.9%）", "86/348（24.7%）"]
      - ["37/140（26.4%）", "5/140（3.6%）"]
\`\`\`
`);
check(labeledChart.includes('class="compare is-single has-labels"'), "对照图在提供标注时加上 has-labels");
check(labeledChart.includes(">17/348（4.9%）<"), "对照图柱旁写出命中次数标注");
check(labeledChart.includes('style="--v:4.9"'), "对照图柱长仍按百分比绘制");
check(chart.includes('type="radio"'), "对照图用单选切换");
check(chart.includes('id="compare-1-mr" checked'), "对照图尊重 default");
check(!chart.includes('id="compare-1-err" checked'), "未选中的指标没有 checked");
check(!/<\s*script\b/i.test(chart), "对照图没有脚本");

expectThrow(
  () => renderMarkdown("```compare\ncategories:\n  - 甲\n"),
  /对照图：代码块没有结束/,
  "拒绝没有结束的对照图",
);

expectThrow(
  () =>
    renderMarkdown(`\`\`\`compare
categories:
  - 甲
windows:
  - 前
  - 后
series:
  - id: a
    label: A
    caption: 注
    values:
      - ["10"]
      - ["150"]
\`\`\`
`),
  /超出刻度/,
  "拒绝超出刻度的对照图数值",
);

const scatter = renderMarkdown(`\`\`\`scatter
xLabel: 提及率
yLabel: 首选推荐率
xmax: "100"
ymax: "30"
unit: "%"
caption: 横轴为提及率。
points:
  - name: 甲
    x: "10.0"
    y: "1.5"
  - name: 乙
    x: "80.0"
    y: "20.0"
\`\`\`
`);
check(scatter.includes('class="plot plot-scatter"'), "散点图生成图形");
check(scatter.includes(">10.0<") && scatter.includes(">1.5<"), "散点图保留原始数值");
check(!/<\s*script\b/i.test(scatter), "散点图没有脚本");

expectThrow(
  () =>
    renderMarkdown(`\`\`\`scatter
xLabel: 提及率
yLabel: 首选
xmax: "100"
ymax: "30"
caption: 注
points:
  - name: 甲
    x: "10"
    y: "40"
\`\`\`
`),
  /散点图：.*超出刻度/,
  "拒绝超出纵轴上限的散点",
);

const line = renderMarkdown(`\`\`\`line
ymax: "80"
unit: "%"
caption: 纵轴同为百分数。
categories:
  - "11-21"
  - "11-22"
  - "11-23"
ticks:
  - "11-21"
  - "11-23"
series:
  - id: mr
    label: 提及率
    values: ["53.8", "45.2", "72.4"]
\`\`\`
`);
check(line.includes('class="plot plot-line"'), "折线图生成图形");
check(line.includes(">72.4<") && line.includes(">45.2<"), "折线图保留原始数值");
{
  const labels = [...line.matchAll(/class="plot-xlabel[^"]*"[^>]*>([^<]+)</g)].map((match) => match[1]);
  check(labels.includes("11-21") && labels.includes("11-23") && !labels.includes("11-22"), "折线图只标出给定日期");
}
check(!/<\s*script\b/i.test(line), "折线图没有脚本");

expectThrow(
  () =>
    renderMarkdown(`\`\`\`line
ymax: "80"
caption: 注
categories:
  - "11-21"
  - "11-22"
  - "11-23"
ticks:
  - "11-21"
  - "11-22"
  - "11-23"
series:
  - id: mr
    label: 提及率
    values: ["10", "20", "30"]
\`\`\`
`),
  /折线图：.*每一个日期/,
  "拒绝把每一天都标在折线横轴上",
);

const footnote = renderMarkdown("正文脚注[^note]。\n\n[^note]: 脚注内容。\n");
check(footnote.includes("footnotes"), "脚注生成列表");
check(footnote.includes("脚注内容"), "脚注保留正文");
check(footnote.includes(">脚注</h2>") || footnote.includes(">脚注<"), "脚注标题为中文");

check(!index.includes("emblem-card") && !index.includes('class="emblem'), "首页文章行没有轨道图标");
check(index.includes('class="post-index"'), "首页文章行保留序号");
check(index.includes('class="post-arrow"'), "首页文章行保留箭头");
check(!published.includes("emblem"), "文章页不包含首页行图标");

check(readingMinutes("<p>" + "字".repeat(2100) + "</p>") === 5, "阅读时长按中文字数估算");
check(readingMinutes("<p>短</p>") === 1, "阅读时长至少一分钟");
const toc = extractToc(renderMarkdown("# 甲\n\n## 乙\n\n### 丙\n\n# 丁\n"));
check(toc.length === 3 && toc[1].level === 2, "目录取最高两级标题");

const first = renderMarkdown("# 第一节\n\n## 第一节\n");
const ids = [...first.matchAll(/id="([^"]+)"/g)].map((match) => match[1]);
check(ids.length === 2 && ids[0] !== ids[1], "重复标题的锚点互不冲突");
check(first.includes("<h2"), "正文一级标题降为 h2");
check(!first.includes("<h1"), "正文不再产生 h1");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "essight-site-"));
try {
  const postsDir = path.join(tmp, "posts");
  const outDir = path.join(tmp, "dist");
  writePost(
    postsDir,
    "format-check.md",
    `---
title: 格式自检
date: 2026-01-15
slug: format-check
summary: 确认表格、代码、公式与参考文献能生成页面。
tags:
  - 自检
author: 构建脚本
references:
  - title: KaTeX
    authors: KaTeX Authors
    year: "2024"
    url: https://katex.org/
    note: 公式渲染
---

中文句子里的 $R^2$。

# 第一节

## 小节

$$
\\hat{\\beta} = (X^{\\top} X)^{-1} X^{\\top} y
$$

| 项 | 值 |
| --- | ---: |
| a | 1 |

\`\`\`python
import math
\`\`\`

见说明[^note]。

<script>alert(1)</script>

[^note]: 脚注内容。
`,
  );
  writePost(
    postsDir,
    "sort-check.md",
    `---
title: 排序自检
date: 2020-01-01
slug: sort-check
summary: 较早的一篇，用于确认首页按日期倒序。
tags:
  - 排序
---

只有一段正文，没有脚注。
`,
  );

  const built = buildFixture(postsDir, outDir);
  check(built.posts === 2, "临时目录可以构建两篇自检文稿");
  const home = fs.readFileSync(path.join(outDir, "index.html"), "utf8");
  const article = fs.readFileSync(path.join(outDir, "posts", "format-check", "index.html"), "utf8");
  const other = fs.readFileSync(path.join(outDir, "posts", "sort-check", "index.html"), "utf8");
  const formatAt = home.indexOf("/posts/format-check/");
  const sortAt = home.indexOf("/posts/sort-check/");
  check(formatAt !== -1 && sortAt !== -1 && formatAt < sortAt, "首页按日期倒序排列");
  check(article.includes("katex-display"), "文章页包含块级公式");
  check(article.includes("table-wrap"), "文章页包含表格");
  check(article.includes("hljs-keyword"), "文章页包含高亮代码");
  check(article.includes("参考文献"), "文章页包含参考文献");
  check(article.includes("https://katex.org/"), "参考文献保留链接");
  const formatHead = article.slice(article.indexOf('class="article-head"'), article.indexOf('class="prose"'));
  check(formatHead.includes("2026-01-15"), "文章顶部有发布日期");
  check(!formatHead.includes("构建脚本"), "文章顶部不重复作者");
  check(!formatHead.includes("萃见札记"), "文章顶部不重复专栏名");
  check(!formatHead.includes("数据口径"), "没有口径时不显示数据口径");
  {
    const parsed = readArticleJsonLd(article);
    check(!parsed.error, `自检文章的 application/ld+json 是合法 JSON${parsed.error ? `（${parsed.error}）` : ""}`);
    check(
      JSON.stringify(parsed.data?.author) === JSON.stringify({ "@type": "Organization", name: "构建脚本" }),
      "自检文章的 author 类型为 Organization，并保留 frontmatter 署名",
    );
  }
  check(home.includes('class="meta-sep"'), "列表日期与阅读时长之间有间隔号");
  check(article.includes(">自检</li>"), "文章页显示标签");
  check(article.includes("&lt;script&gt;"), "文章页转义原始 HTML");
  check(!/<\s*script(?![^>]*type="application\/ld\+json")/i.test(article), "文章页没有可执行脚本");
  check(!other.includes("脚注内容"), "另一篇文章不会串入脚注");
  check(article.includes(`href="${cssHref}"`), "文章页使用根路径样式");
  check(!article.includes("exhibit.js"), "文章页不加载展示脚本");
  check(!article.includes("文稿仓库"), "文章页没有文稿仓库入口");
  check(article.includes('class="article-footer"'), "文章页使用统一文末署名");
  check(article.includes("ESSIGHT NOTES · 萃见札记"), "文章页脚眉标对每篇都生成");
  check(
    article.includes("萃见智能（Essight）专注于生成式搜索（GEO）监测与数据分析。本文由 Essight Tech Team 撰写。"),
    "文章页脚署名为模板固定文案",
  );
  check(article.includes('class="site-footer"'), "文章页保留站点页脚");
  check(article.includes('href="/feed.xml">订阅</a>'), "文章页站点页脚保留订阅");
  check(!article.includes("emblem-hero"), "文章页标题区没有装饰图形");
  check(home.includes('href="/feed.xml">订阅</a>'), "首页页脚保留订阅");
  check(!home.includes('class="article-footer"'), "首页列表页不用文章页脚");
  check(!home.includes("本文由"), "首页不出现文章落款");
  check(article.includes('class="toc"') && article.includes('href="#第一节"'), "文章页有目录");
  check(!other.includes('class="toc"'), "没有小节的文章不生成目录");
  check(home.includes("约 1 分钟"), "列表显示阅读时长");
  check(!formatHead.includes("约 1 分钟"), "文章顶部不放阅读时长");
  check(!home.includes("emblem-card") && !home.includes('class="emblem'), "列表不再放轨道图标");
  check(home.includes('class="post-index"') && home.includes('class="post-arrow"'), "列表保留序号和箭头");
  check(article.includes('rel="prev"') && article.includes("/posts/sort-check/"), "较新的文章指向较早的一篇");
  check(other.includes('rel="next"') && other.includes("/posts/format-check/"), "较早的文章指向较新的一篇");
  check(article.includes('content="light dark"'), "文章页跟随系统深浅色");
  check(article.includes("view-transition-name: post-format-check"), "文章标题参与视图过渡");
  check(home.includes("view-transition-name: post-format-check"), "列表标题参与视图过渡");
  check(home.includes('class="filters"'), "多标签时出现标签筛选");

  const untouched = fs.readFileSync(path.join(real.outDir, "index.html"), "utf8");
  check(untouched.includes("高提及率的盲区"), "自检构建没有改写正式首页");
  check(!untouched.includes("格式自检"), "正式首页没有自检标题");

  const emptyDir = path.join(tmp, "empty-posts");
  fs.mkdirSync(emptyDir);
  const emptyBuilt = buildFixture(emptyDir, path.join(tmp, "empty-out"));
  check(emptyBuilt.posts === 0, "空目录构建为零篇文章");
  const emptyHome = fs.readFileSync(path.join(tmp, "empty-out", "index.html"), "utf8");
  check(emptyHome.includes("暂无文章。"), "没有文章时列表留一行空状态");
  check(!emptyHome.includes("/posts/"), "没有文章时首页没有文章链接");

  expectThrow(
    () => {
      const dir = path.join(tmp, "bad-date");
      writePost(
        dir,
        "bad-date.md",
        "---\ntitle: 坏日期\ndate: 2026-02-31\nslug: bad-date\nsummary: 无效日期。\n---\n\n正文。\n",
      );
      buildFixture(dir, path.join(tmp, "bad-date-out"));
    },
    /date 不是有效日期/,
    "拒绝不存在的日期",
  );

  expectThrow(
    () => {
      const dir = path.join(tmp, "bad-slug");
      writePost(
        dir,
        "Bad.md",
        "---\ntitle: 坏标识\ndate: 2026-01-01\nslug: Bad\nsummary: 大写标识。\n---\n\n正文。\n",
      );
      buildFixture(dir, path.join(tmp, "bad-slug-out"));
    },
    /slug/,
    "拒绝非法 slug",
  );

  expectThrow(
    () => {
      const dir = path.join(tmp, "mismatch");
      writePost(
        dir,
        "other-name.md",
        "---\ntitle: 文件名不一致\ndate: 2026-01-01\nslug: right-name\nsummary: 文件名须与 slug 一致。\n---\n\n正文。\n",
      );
      buildFixture(dir, path.join(tmp, "mismatch-out"));
    },
    /文件名必须是/,
    "文件名必须与 slug 一致",
  );

  expectThrow(
    () => {
      const dir = path.join(tmp, "bad-url");
      writePost(
        dir,
        "bad-url.md",
        "---\ntitle: 坏链接\ndate: 2026-01-01\nslug: bad-url\nsummary: 参考文献协议不允许。\nreferences:\n  - title: 坏链接\n    url: javascript:alert(1)\n---\n\n正文。\n",
      );
      buildFixture(dir, path.join(tmp, "bad-url-out"));
    },
    /仅允许 http 或 https/,
    "拒绝参考文献中的 javascript 地址",
  );

  expectThrow(
    () => {
      const dir = path.join(tmp, "unknown");
      writePost(
        dir,
        "unknown.md",
        "---\ntitle: 未知字段\ndate: 2026-01-01\nslug: unknown\nsummary: 有拼写错误的字段。\ndraft: true\n---\n\n正文。\n",
      );
      buildFixture(dir, path.join(tmp, "unknown-out"));
    },
    /未知字段 draft/,
    "拒绝未定义的 frontmatter 字段",
  );

  expectThrow(
    () => buildSite({ root, outDir: path.join(root, "src") }),
    /输出目录必须是 dist/,
    "拒绝把输出写进源码目录",
  );

  expectThrow(
    () => {
      const dir = path.join(tmp, "nested");
      fs.mkdirSync(path.join(dir, "nested"), { recursive: true });
      fs.writeFileSync(path.join(dir, "nested", "note.md"), "正文");
      buildFixture(dir, path.join(tmp, "nested-out"));
    },
    /不支持子目录/,
    "拒绝 posts 子目录",
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failed > 0) {
  console.error(`自检未通过：${failed} 项`);
  process.exit(1);
}

console.log("自检通过");
