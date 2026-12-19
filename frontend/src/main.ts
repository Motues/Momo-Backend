import './style/main.css';
import momo from './api';
import { defineMomoElement } from './web-component';

// IIFE/ESM 共用入口：浏览器里保留全局 window.momo（CDN 用法 momo.init 不变）
momo.defineElement = defineMomoElement;
if (typeof window !== 'undefined') {
  (window as any).momo = momo;
}

export default momo;
