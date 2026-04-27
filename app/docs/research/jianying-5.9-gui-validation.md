# 剪映 5.9 GUI 验收报告

> 验收日期: ________ 验收人: ________
> 测试草稿: `aiedit_smoke_test`
> 生成方式: AiEdit V0.4.1 → Skill Adapter → JyProject API

---

## 1. 生成环境

| 项目 | 值 |
|---|---|
| Skill 版本 | 1.5.0 |
| Skill 路径 | `E:\AiProject\skills\jianying` |
| Python | `python` (依赖检测确认) |
| 生成时间 | 2026-04-25 |
| 草稿目录 | `C:\Users\%USERNAME%\AppData\Local\JianyingPro\User Data\Projects\com.lveditor.draft\aiedit_smoke_test` |
| 生成脚本 | `%TEMP%\aiedit_smoke_test.py` |

---

## 2. CLI 端已知证据（无需 GUI）

| 检查项 | 结果 | 证据 |
|---|---|---|
| JyProject API 可用 | ✅ | `python -c "from jy_wrapper import JyProject"` 成功 |
| 脚本执行成功 | ✅ | `[OK] Project 'aiedit_smoke_test' saved and patched.` |
| draft_inspector 可读 | ✅ | `show --name "aiedit_smoke_test" --kind content --json` 返回完整 JSON |
| 版本 | ✅ | `"app_version": "5.9.0"`, internal `360000` |
| 画布尺寸 | ✅ | `1920x1080`, ratio `"original"` |
| 时长 | ✅ | `5000000` us = 5s |
| 轨道数 | ✅ | 1 轨 (`Subtitles`, type `"text"`) |
| 字幕片段存在 | ✅ | segment `5ea5a6dd6785406fa4ee8302a337e803` |
| 字幕时间 | ✅ | `target_timerange: {start: 1000000, duration: 4000000}` = 1s→5s |
| 字幕内容 | ✅ | `"AiEdit 测试字幕"` |
| 素材引用 | ✅ | `material_id: "12f93380f74343578215ce73f24986a1"` |
| `draft_content.json` 可写入 | ✅ | 由 JyProject API 自动生成（加密格式处理） |

---

## 3. GUI 验收 — 第一轮 (aiedit_smoke_test: 仅字幕)

| # | 验收项 | 结果 | 备注 |
|---|---|---|---|
| 1 | 草稿列表可见 | ✅ | 列表中出现 `aiedit_smoke_test` |
| 2 | 草稿可打开 | ✅ | 正常进入编辑界面 |
| 3 | 时间线存在视频片段 | ❌ | 烟雾测试仅含字幕，无视频 |
| 4 | 字幕存在 | ✅ | `"AiEdit 测试字幕"` 可见 |
| 5 | 字幕时间正确 | ✅ | 1s → 5s |
| 6 | 预览可播放 | — | 无视频素材，跳过 |

> 结论: JyProject 字幕 API 验证通过。视频片段需第二轮测试。

---

## 3b. GUI 验收 — 第二轮 (aiedit_video_test: 视频+音频+字幕)

**生成参数**：
- 素材: `11b96e09-6c9f-4539-8dc8-5e6241b80c7f_original.mp4` (720x1280)
- 裁剪: `source_start=3s, duration=7s` (即 sourceIn=3s, sourceOut=10s)
- 字幕: `0.5s → 6.5s`
- 画布: 720x1280 (跟随素材比例)

**CLI 端已确认**：

| 字段 | 值 |
|---|---|
| VideoTrack segment | `target_timerange {0s→7s}`, `source_timerange {3s→10s}` |
| Subtitles segment | `target_timerange {0.5s→6.5s}` |
| 视频素材 path | `D:\360Downloads\jianying\11b96e09-6c9f-4539-8dc8-5e6241b80c7f_original.mp4` |

| # | 验收项 | 结果 | 备注 |
|---|---|---|---|
| 1 | 草稿列表可见 | ✅ | |
| 2 | 草稿可打开 | ✅ | |
| 3 | 视频片段存在 | ✅ | |
| 4 | 视频 sourceIn/Out 正确 (3s→10s) | ✅ | |
| 5 | 视频时长 7s | ✅ | |
| 6 | 音频存在 | ✅ | |
| 7 | 字幕存在 | ✅ | |
| 8 | 字幕时间正确 (0.5s→6.5s) | ✅ | |
| 9 | 预览可播放 | ✅ | |
| 10 | 保存后重新打开正常 | ✅ | |

---

## 4. 草稿清单

```text
draft_inspector.py list:
1. HENTAI Apples JAPAN
2. aiedit_smoke_test
```

---

## 5. 结论

- [x] 第一轮（字幕）GUI 验收通过
- [x] 第二轮（视频+音频+字幕）GUI 验收通过 — 视频/音频/字幕均正确
- [x] V0.4.1 完成 → 可进入 V0.5
