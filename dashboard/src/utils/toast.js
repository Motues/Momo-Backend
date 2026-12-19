/**
 * 轻量 Toast 提示。
 *
 * 配色统一由 style.css 的 `.momo-toast` / `.momo-toast-<type>` 负责（含深色覆盖），
 * 这里只负责几何定位与入场/退场动画 —— 这些是测试断言过的内联样式，保持不变。
 * 对外 API（toast()、toast.success/error/warning/info、默认导出）也不变。
 */
const styles = {
  success: { iconClass: 'fa-circle-check' },
  warning: { iconClass: 'fa-circle-exclamation' },
  error: { iconClass: 'fa-circle-xmark' },
  info: { iconClass: 'fa-circle-info' },
};

let toastId = 0;

function show(message, type = 'info', duration = 3000) {
  const s = styles[type];
  const id = `toast-${++toastId}`;

  const el = document.createElement('div');
  el.id = id;
  // 颜色走样式类（同一处维护浅色/深色两套）
  el.className = `momo-toast momo-toast-${type}`;
  // 读屏可感知：错误用 alert / assertive，其余用 status / polite
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
  el.setAttribute('aria-atomic', 'true');
  // 使用 textContent 而非 innerHTML：message 可能来自服务端响应，
  // 直接 innerHTML 会形成 DOM XSS 注入点。
  const icon = document.createElement('i');
  icon.className = `fa-solid ${s.iconClass}`;
  icon.style.flexShrink = '0';
  const text = document.createElement('span');
  text.textContent = message === undefined || message === null ? '' : String(message);
  el.appendChild(icon);
  el.appendChild(text);
  Object.assign(el.style, {
    position: 'fixed',
    top: '16px',
    right: '16px',
    zIndex: '9999',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '10px 16px',
    borderRadius: '8px',
    fontSize: '14px',
    fontWeight: '500',
    lineHeight: '1.4',
    opacity: '0',
    transform: 'translateX(100%)',
    transition: 'opacity 0.25s ease, transform 0.25s ease',
    maxWidth: '360px',
  });
  document.body.appendChild(el);

  requestAnimationFrame(() => {
    el.style.opacity = '1';
    el.style.transform = 'translateX(0)';
  });

  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(100%)';
    setTimeout(() => el.remove(), 250);
  }, duration);
}

export function toast(message, type) {
  show(message, type);
}

toast.success = (msg) => show(msg, 'success');
toast.error = (msg) => show(msg, 'error');
toast.warning = (msg) => show(msg, 'warning');
toast.info = (msg) => show(msg, 'info');

export default toast;
