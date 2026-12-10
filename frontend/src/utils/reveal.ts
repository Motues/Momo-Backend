/**
 * 入场动画（评论区的滚动浮现）。
 *
 * 与 Momo 站点 `src/utils/reveal.ts` 是**同一套 HTML 契约**：模板里写
 * `data-reveal="rise"`，脚本只负责在合适的时机给元素加 `.is-revealed`；
 * 起止态、时长、曲线全在 `src/style/main.css`，两边模板可以整段复制。
 *
 * 与站内版本的区别只有「谁来驱动」：站点是整页 + swup 换页，需要等换页动画结束、
 * 还要处理按行错峰；这里是嵌进任意页面的小组件，只做三件事：
 * - 评论是异步长出来的，靠 MutationObserver 兜住；
 * - 元素越过触发线（视口底部往上 40px）就落位，其余交给 IntersectionObserver；
 * - 滚到页面最底部时兜底落位（末尾的元素再也无法「再往视口里进 40px」）。
 *
 * 状态全部落在 DOM 上（不上任何闭包变量），所以重复初始化、宿主重复挂载都不会错。
 */

const REVEAL_ATTR = 'data-reveal';
const REVEALED_CLASS = 'is-revealed';
const CONTAINER_CLASS = 'comment-container';
/** 闸门类：样式里的动画规则只在有这个类的容器上生效（脚本没起来时内容照常可见） */
const GATE_CLASS = 'is-reveal-on';
/**
 * 关闭入场动画的容器类：宿主通过 `momo.init({ reveal: false })` 关闭时由组件打上。
 * 同一页面可能还有别的实例调用了 initReveal()，这里必须把它们排除在闸门与对账之外，
 * 否则「关闭动画」的容器会被另一个实例重新藏起来。
 */
const REVEAL_OFF_CLASS = 'is-reveal-off';
/**
 * 触发线：元素顶边越过「视口底部往上 40px」就入场。
 *
 * 不用整屏的百分比：评论区经常紧跟在正文末尾，触发线以下那一段就是完全不可见的
 * 空白，**空白上限就是这个值**；40px 只剩贴着底边的一条，看起来是从屏幕下沿浮上来。
 */
const OFFSET = 40;
/** 异步内容的合并窗口：一次 DOM 批量渲染只对账一次，避免每一批都读布局 */
const SETTLE_MS = 60;

let observer: IntersectionObserver | null = null;
let watched = new Set<HTMLElement>();
let started = false;
let firstRun = true;
let timer = 0;
let scrollFrame = 0;

function containers(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(`.${CONTAINER_CLASS}`)).filter(
    (el) => !el.classList.contains(REVEAL_OFF_CLASS),
  );
}

/** 给容器打闸门：先有类，隐藏态才会在首帧生效（不会先亮一下再藏起来） */
function claim(): void {
  for (const el of containers()) el.classList.add(GATE_CLASS);
}

/** 加类即落位；类留在 DOM 上，所以这一页不会再被隐藏（含 resize / 再观察） */
function reveal(el: HTMLElement): void {
  if (!el.isConnected || el.classList.contains(REVEALED_CLASS)) return;
  el.classList.add(REVEALED_CLASS);
  observer?.unobserve(el);
  watched.delete(el);
}

/** 这一帧还没入场的元素：容器内的 `data-reveal`（已落位的不再参与） */
function pending(): HTMLElement[] {
  const targets = new Set<HTMLElement>();
  for (const container of containers()) {
    for (const el of Array.from(container.querySelectorAll<HTMLElement>(`[${REVEAL_ATTR}]`))) {
      if (!el.classList.contains(REVEALED_CLASS)) targets.add(el);
    }
  }
  return [...targets];
}

function sync(): void {
  claim();

  // 首屏时浏览器可能还没为这些元素算过样式，同一帧里直接加 .is-revealed
  // 会没有过渡（直接跳到终态）。强制读一次布局，让「隐藏态」先落地。
  if (firstRun) {
    firstRun = false;
    void document.body.offsetHeight;
  }

  // 元素被换掉（重新 init、切文章）时把观察停掉，集合不会越积越多
  for (const el of [...watched]) {
    if (!el.isConnected) {
      observer?.unobserve(el);
      watched.delete(el);
    }
  }

  const line = window.innerHeight - OFFSET;
  for (const el of pending()) {
    const { top } = el.getBoundingClientRect();
    // 顶部已经越过触发线的直接显现：首屏可见的元素、以及此时位于视口上方的元素
    // 都属于这一类 —— 后者不会再和视口相交，等观察器只会永远不显示。
    if (!observer || top < line) {
      reveal(el);
      continue;
    }
    if (!watched.has(el)) {
      watched.add(el);
      observer.observe(el);
    }
  }

  revealAtPageEnd();
}

/**
 * 滚到页面最底部（或页面根本滚不动）时，末尾的元素再也无法「再往视口里进 40px」，
 * 只靠带 -40px 底边的观察器会一直停在 opacity: 0 —— 最后一串评论就会中招。
 * 这里补一次「只要露出来就落位」。
 */
function revealAtPageEnd(): void {
  const scrolledToEnd =
    window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  if (!scrolledToEnd) return;

  const viewport = window.innerHeight;
  for (const el of [...watched]) {
    if (el.isConnected && el.getBoundingClientRect().top < viewport) reveal(el);
  }
}

function onScroll(): void {
  if (scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    revealAtPageEnd();
  });
}

/** 异步内容（评论渲染、懒加载）用一次短去抖就够，不必每来一个节点都重排 */
function scheduleSync(): void {
  if (timer) return;
  timer = window.setTimeout(() => {
    timer = 0;
    sync();
  }, SETTLE_MS);
}

export function initReveal(): void {
  // 全局的观察器 / 监听只装一次；但每次调用都要重新对账 ——
  // 同一个页面可能有第二个评论容器（换文章、多实例），新容器的闸门与首屏状态都靠这次对账。
  if (!started) {
    started = true;

    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        (entries) => {
          // 一轮回调可能同时点亮好几条评论：按视觉顺序落位，观感才是一条接一条
          entries
            .filter((entry) => entry.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
            .forEach((entry) => reveal(entry.target as HTMLElement));
        },
        // 底部内收 OFFSET：元素要越过触发线才入场，线以下留的那一小截就是极限空白
        { rootMargin: `0px 0px -${OFFSET}px 0px` },
      );
    }

    new MutationObserver(scheduleSync).observe(document.body, {
      childList: true,
      subtree: true,
    });

    // 底部兜底：滚动 / 视口变化都可能在「已经到底」时把最后一批元素露出来
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
  }

  sync();
}
