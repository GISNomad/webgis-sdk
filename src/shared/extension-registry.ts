/**
 * 可选扩展注册表（零引擎依赖）
 *
 * 用于把 three / deck.gl 等按需扩展与被依赖的引擎解耦：
 * 主入口不静态也不动态 import 可选包，宿主显式 import 'webgis-sdk/three' 后
 * 由该入口注册扩展构造器，引擎实例化时从注册表解析。
 */

const extensionRegistry = new Map<string, unknown>();

/** 注册可选扩展构造器（同名重复注册以最后一次为准） */
export function registerOptionalExtension(key: string, ctor: unknown): void {
  extensionRegistry.set(key, ctor);
}

/** 解析已注册的可选扩展构造器；未注册时返回 undefined */
export function resolveOptionalExtension<T>(key: string): T | undefined {
  return extensionRegistry.get(key) as T | undefined;
}

/** 移除已注册扩展，便于测试隔离 */
export function unregisterOptionalExtension(key: string): void {
  extensionRegistry.delete(key);
}
