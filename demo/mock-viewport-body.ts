/** 视口时间轴示例用模拟数据源片段，由 OL / Cesium 两端共用 */
import MOCK_VIEWPORT_SRC from './mock-viewport-timeline.js?raw';

export const MOCK_VIEWPORT_BODY = MOCK_VIEWPORT_SRC.replace(/^export /gm, '');
