<div align="center">
  <a name="top"></a>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/skillnet-header-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/skillnet-header-light.png">
    <img src="./docs/assets/skillnet-header-light.png" width="720" alt="">
  </picture>

  <h1>SkillNet for DeepSeek Harness</h1>
  <p>查找智能体技能，看清它们如何搭配，直接在对话中使用。</p>
  <p>
    <a href="#quick-start"><strong>在 DSH 中安装</strong></a> ·
    <a href="#demo">观看演示</a> ·
    <a href="./README.md" lang="en">English</a>
  </p>
  <p>
    <a href="https://www.npmjs.com/package/skillnet-dsh"><img src="https://img.shields.io/npm/v/skillnet-dsh?style=flat&amp;color=0B7564" alt="npm 包版本"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-606B78?style=flat" alt="MIT 许可证"></a>
  </p>
</div>

<a name="quick-start"></a>
<a name="install-via-dsh"></a>

## 快速开始

**运行要求** · [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) `>=0.2.2-rc.1 <0.3.0` · Python 3.10+（也可由 `uv` 准备环境）

1. 在 DeepSeek Harness 中打开 **插件 → 添加插件**，输入 `skillnet-dsh`。
2. 启用插件，从左侧栏打开 **SkillNet**。
3. 如果出现初始化向导，选择下载源并点击 **开始安装**。环境就绪后，打开 **发现**，搜索并预览一个技能。

<details>
<summary>安装排障、语言和更新</summary>

- **Python 环境。** 向导找不到 Python 或 `uv` 时，可安装 Python 3.10+，再点击 **重新检测**。下载较慢时可切换 **国内镜像**，或展开 **安装日志** 查看失败原因。
- **语言和主题。** 默认跟随 DSH 的主题和语言。打开 **设置 → 插件语言**，可以单独选择 **中文**、**英文** 或 **跟随 DSH**。
- **插件更新。** 通过包名安装的用户可在 **设置 → 插件版本 → 检查更新** 中安装兼容版本，完成后重启 DSH。通过本地目录安装时，更新目录中的文件后重启 DSH。

</details>

<a name="demo"></a>

## 产品演示

https://github.com/user-attachments/assets/8ba856ac-4188-4956-82f4-5a69d81e5ad0

[下载演示原片](https://github.com/zjunlp/SkillNet-dsh/releases/download/v0.8.0/skillnet-dsh-demo-zh.mp4)

<a name="workspace"></a>
<a name="workflows"></a>

## 从核对报表到生成月报

一个技能把可复用的操作步骤写在 `SKILL.md` 里，还可以附带脚本和参考资料。

### 搜索并安装技能

在 **发现 → 语义** 中搜索「检查电子表格里的缺失字段和异常值」。打开结果，查看文件和已有评估，再点击 **安装** 选择目标库。你也可以在 **我的技能库** 中管理 DSH 个人技能、为项目新建库，或连接已有文件夹。

### 找出适合搭配的技能

在下图的示例库中，`report-check` 负责核对数据，`weekly-notes` 接着整理周报。点开连线，能看到两个技能适合搭配的场景，还能按行号跳转到 `SKILL.md` 原文。要为自己的库生成关系图，点击 **建图** 并接入[向量服务](#models-and-configuration)。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/zh-CN/skill-graph-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/zh-CN/skill-graph-light.png">
  <img src="./docs/screenshots/zh-CN/skill-graph-light.png" alt="关系图选中了 report-check 到 weekly-notes 的连线，右侧展示适用场景和原文行号">
</picture>

### 直接在对话中选用技能

> 用我的报表分析库先核对原始报表，再按主题汇总本月进展。

这次要写月报，DSH 为 `report-check` 搭配了 `monthly-notes`。下方卡片显示两个技能都已加载。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/zh-CN/chat-routing-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/zh-CN/chat-routing-light.png">
  <img src="./docs/screenshots/zh-CN/chat-routing-light.png" alt="DSH 对话中的 SkillNet 选技卡片显示已加载 report-check 和 monthly-notes">
</picture>

还没建图也能自动选技。想指定技能时，点击输入框旁的 **选择 SkillNet 技能**，可跨库搜索并加入对话草稿。

### 把这次对话保存为技能

下个月还要做同样的报表？在 **创建 → DSH 对话** 中选择这次对话，生成 `SKILL.md` 草稿，编辑、评估后安装到技能库。你也可以从任务描述、任务记录、文档或 GitHub 仓库起草。

<details>
<summary>评估、恢复技能和更新图谱</summary>

- **评估。** 查看安全性、完整性、可执行性、成本意识和可维护性五项评级。用 **批量评估** 可以检查整个技能库。
- **恢复。** 在 **管理 → 已移除技能** 中恢复已卸载的技能。
- **更新图谱。** 技能库有变化时，点击 **更新图谱**。在建图记录里可查看进度或继续中断的任务。

</details>

<a name="models-and-configuration"></a>
<a name="architecture"></a>
<a name="faq"></a>

## 模型和配置

创建、评估和对话内自动选技默认复用 DSH 的模型。第一次使用可以直接从 **发现** 或对话快捷选技开始，无需在 SkillNet 中配置模型。需要建图时，在 **设置 → 向量模型** 中接入兼容 OpenAI Embeddings 的服务。

<details>
<summary>各项功能需要哪些模型？</summary>

| 操作 | 默认模型 | 向量服务 |
| --- | --- | --- |
| 浏览、搜索、预览、安装或手动选技 | 无需对话模型 | 公开目录的语义搜索由目录服务提供 |
| 建立或更新关系图 | DSH 默认模型或所选对话的模型 | 需要 |
| 创建或评估技能 | DSH 默认模型或所选对话的模型 | 无需 |
| 使用关系图选技 | 当前 DSH 对话的模型 | 图谱检索需要 |
| 未建图或跨库选技 | 当前 DSH 对话的模型按技能描述匹配 | 无需 |

在 **设置 → 高级设置** 中，可以为分析、创建与评估配置兼容 OpenAI Chat Completions 的接口，也可以为技能路由配置 DeepSeek Messages 接口。API 密钥由 DSH 凭据服务保管。公开技能下载失败时，可用 **设置** 中的网络诊断，或在 **高级设置** 中配置 GitHub 镜像或令牌。

</details>

<a name="repository-layout"></a>
<a name="build-from-source"></a>

## 参与开发

<details>
<summary>本地构建与验证</summary>

使用 Node.js 22.19+ 和已激活的 Python 3.10+ 虚拟环境。

```sh
npm ci
python -m pip install -r requirements.txt
npm run typecheck
npm run build
npm run check
npm test
python -m unittest discover -s test -p '*_test.py'
```

构建完成后，可在 **DSH → 插件 → 添加插件** 中输入仓库的绝对路径。复用现有 Python 环境时，先安装 [requirements.txt](./requirements.txt) 中固定的依赖，再在启动 DSH 前设置 `DSH_SKILLNET_PYTHON`。

React 工作台和对话扩展从 [client/entry.tsx](./client/entry.tsx) 进入。Cordis 插件在 [src/index.js](./src/index.js) 注册服务与工具，[python/worker.py](./python/worker.py) 负责调用 SkillNet SDK。修改 `client/` 后需重新构建，并一同提交生成的 `src/panel.js`。

在 Windows 上运行 `npm run capture:showcase`，可以使用 DSH 桌面端、Playwright、Chromium 和带示例技能的临时环境，更新两张截图的中英文与深浅主题版本。

</details>

[反馈问题](https://github.com/zjunlp/SkillNet-dsh/issues) · [发布记录](https://github.com/zjunlp/SkillNet-dsh/releases)

---

本插件属于 ZJUNLP SkillNet 项目。[SkillNet](https://github.com/zjunlp/SkillNet) · [Python SDK](https://pypi.org/project/skillnet-ai/) · [公开技能目录](https://skillnet.openkg.cn/resources) · [论文](https://arxiv.org/abs/2603.04448)

<a name="citation"></a>
<details>
<summary>引用 SkillNet</summary>

```bibtex
@article{liang2026skillnet,
  title={{SkillNet}: Create, Evaluate, and Connect {AI} Skills},
  author={Liang, Yuan and Zhong, Ruobin and Xu, Haoming and Jiang, Chen and Zhong, Yi and Fang, Runnan and Gu, Jia-Chen and Deng, Shumin and Yao, Yunzhi and Wang, Mengru and others},
  journal={arXiv preprint arXiv:2603.04448},
  year={2026}
}
```

</details>

<a name="license"></a>

[MIT 许可证](./LICENSE) · [第三方声明](./NOTICE) · <a href="#top">返回顶部</a>
