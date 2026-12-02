/*!
 * opening-preset-forge (始弦的魔法大典)
 * Copyright (c) 2026 AkarisRotile. All Rights Reserved.
 * Source-Available / NOT Open Source.
 * 严禁未经事前书面授权的二改、二传、分发、移植、摘抄或“先斩后奏”式使用。
 * Upstream card spec attribution: [https://github.com/The-poem-of-destiny/Destined-Poem-Card](https://github.com/The-poem-of-destiny/Destined-Poem-Card)
 */
// 版本号唯一真源是 manifest.json：构建时把下面这行写成真实版本；源里的值是占位。
var OPF_VERSION = "1.28.1";
//@module 00-header — 文件头与总说明

// ============================================================================
// 始弦的魔法大典 (openingPresetForge)
// SillyTavern / Tavern Helper 悬浮窗扩展：一键走完 创作技能→装备→道具→资产→
// 背景→新输出 流程，调用酒馆当前主 API（generateRaw），最终一键导出 .preset.json
// ----------------------------------------------------------------------------
// 设计要点：
//  * 零相对 import / 无第三方依赖：只用 SillyTavern.getContext() 公开面 + 全局
//    jQuery / toastr（不可用则用内置降级提示）。
//  * 能力探测 + 优雅降级：grep 每个能力分支都会 console 记录走了哪条路。
//  * 世界书上下文：优先尝试动态读取酒馆当前激活世界书；失败则允许本地导入
//    世界书 json 文件；再不行退化为纯角色卡 + 手动粘贴。
//  * 安全：模型/用户文本一律 textContent 渲染，不用 innerHTML 插入外部内容。
// ============================================================================
'use strict';
