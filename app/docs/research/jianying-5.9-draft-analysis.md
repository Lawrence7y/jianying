# 剪映 Windows 5.9 草稿格式分析

> 分析日期: 2026-04-25
> 样本: `D:\JianyingPro\JianyingPro Drafts\4月25日\`
> 分析工具: AiEdit V0.4 jianying/draftAnalyzer

---

## 1. 样本目录结构

```
D:\JianyingPro\JianyingPro Drafts\4月25日/
├── draft_content.json           # 加密 — 不可读
├── draft_content.json.bak       # 加密 — 不可读
├── draft_meta_info.json         # 加密 — 不可读
├── draft_settings               # ✅ 可读 (INI)
├── key_value.json               # ✅ 可读 (JSON) — 素材/片段映射
├── attachment_editing.json      # ✅ 可读 (JSON) — 编辑元数据
├── attachment_pc_common.json    # ✅ 可读 (JSON) — AI/模板元数据
├── draft_biz_config.json        # ✅ 可读 (空文件)
├── draft_virtual_store.json     # ✅ 可读 (JSON) — 虚拟素材目录
├── draft_agency_config.json     # 未检查
├── draft_cover.jpg              # 封面图
├── .backup/
├── Resources/
│   ├── audioAlg/
│   ├── digitalHuman/
│   └── videoAlg/
├── common_attachment/
├── adjust_mask/
├── matting/
├── qr_upload/
├── smart_crop/
└── subdraft/
```

### 加密文件

| 文件 | 大小 | 格式 | 状态 |
|---|---|---|---|
| `draft_content.json` | 16,376 bytes | 二进制 blob | ❌ 加密 |
| `draft_content.json.bak` | ~15,000 bytes | 二进制 blob | ❌ 加密 |
| `draft_meta_info.json` | ~6,000 bytes | Base64 单行 | ❌ 加密 |

### 可读文件摘要

| 文件 | 关键信息 |
|---|---|
| `draft_settings` | `draft_create_time=1777110307`, `real_edit_seconds=55`, platform=windows |
| `key_value.json` | 素材映射: `materialId: "6a51e369a357bbe0408cd824072cd558"`, `materialName: "11b96e09-6c9f-4539-8dc8-5e6241b80c7f_original.mp4"`, `segmentId: "027939B6...A93CA2D"` |
| `attachment_editing.json` | `version: "1.0.0"`, `edit_type: 0` |
| `draft_virtual_store.json` | 虚拟素材引用 5 个 child_id |

---

## 2. 加密分析

**剪映 Windows 5.9 的草稿内容文件 (`draft_content.json`) 采用专有加密方案**：

- 文件扩展名为 `.json` 但内容为二进制/加密数据
- 第一字节 `E9` — 不是标准 JSON（`{` = 0x7B）
- `.bak` 备份文件同样加密
- `draft_meta_info.json` 为单行 Base64 编码

**这意味着**：
- ❌ 无法通过文件分析确认 material / track / segment / subtitle 字段结构
- ❌ 无法通过文件分析确认时间单位和路径规则
- ❌ 无法直接写出 `draft_content.json` 被剪映 5.9 识别

---

## 3. 可确认信息（来自可读元数据文件）

### 3.1 素材标识

`key_value.json` 揭示了剪映的素材引用结构：

```json
{
  "materialCategory": "media",
  "materialId": "6a51e369a357bbe0408cd824072cd558",
  "materialName": "11b96e09-6c9f-4539-8dc8-5e6241b80c7f_original.mp4",
  "materialSubcategory": "local",
  "materialThirdcategory": "导入",
  "segmentId": "027939B6-BDFD-4731-A19F-BADB0A93CA2D"
}
```

- `materialId` 是 32 位 hex hash
- `segmentId` 是 GUID
- 素材名保留原始文件名
- 素材存储在 `local` subcategory 下

### 3.2 草稿元数据

`draft_settings`：
- 平台：`windows`
- 时间戳使用 Unix 秒 (`draft_create_time=1777110307`)
- 编辑时长和按键数被记录

`attachment_editing.json`：
- 启用版本号 `"1.0.0"`

---

## 4. 结论

### 4.1 V0.4 可行性评估

| 目标 | 状态 | 说明 |
|---|---|---|
| analyzer 读取样本 | ✅ | 可读取目录结构和可读 JSON |
| 输出 analysis report | ✅ | 可基于可读文件生成 |
| 识别关键 JSON 文件 | ✅ | 文件列表已识别 |
| 确认 material/track/segment 字段 | ❌ | 核心内容文件加密，字段结构不可知 |
| 确认时间单位 | ❌ | 同上 |
| 确认素材路径规则 | ❌ | 同上 |
| 校准 writer | ❌ | 无法写出被剪映识别的 `draft_content.json` |
| 生成草稿被剪映 5.9 识别 | ❌ | 需要解密或使用 SDK |

### 4.2 路径建议

剪映 5.9 的专有加密使得**直接从文件层面写入草稿**不可行。但 `项目开发.md` 第 18.5 节已经预见了这一点：

```text
TimelineModel → JianyingDraftCompiler → JianyingSkillAdapter
```

**建议 V0.4 后续方向**：

1. **保持当前 V0.4 交付**：analyzer + compatibility + compiler + debug package writer + UI 已全部完成
2. **V0.4.1 改为剪映 CLI/Skill 研究**：探索剪映 Skills / CLI 是否提供可编程的草稿创建接口，而非直接写文件
3. **debug package 作为中间产物**：保留当前 `导出调试包` 功能，作为向 CLI/Skill 转换器传递数据的桥梁
4. **如果 CLI/Skill 通道存在**：编写 `JianyingSkillAdapter` 将 JianyingDraftModel 转换为 CLI 命令

---

## 5. 附录：当前可生成的诊断信息

```
draft_meta_info.json: Base64 encrypted (约 6000 bytes)
draft_content.json: Binary encrypted (16376 bytes)
draft_content.json.bak: Binary encrypted

Readable files: 6 (draft_settings, key_value.json, attachment_editing.json,
                    attachment_pc_common.json, draft_biz_config.json, draft_virtual_store.json)
```
