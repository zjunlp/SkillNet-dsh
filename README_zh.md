<a id="top"></a>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/skillnet-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/skillnet-logo-light.png">
    <img src="./docs/assets/skillnet-logo-light.png" width="260" alt="SkillNet for DeepSeek Harness">
  </picture>

  <h1>SkillNet for DeepSeek Harness</h1>

  <p>
    <b>将 SkillNet 引入 DeepSeek Harness，在桌面端完成本地技能的发现、组织、关系分析、对话调用与持续沉淀。</b>
  </p>

  <p>
    <a href="https://www.npmjs.com/package/skillnet-dsh/v/0.7.2"><img src="https://img.shields.io/badge/npm-0.7.2-078b6b?logo=npm&logoColor=white" alt="skillnet-dsh 0.7.2 on npm"></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/DSH-0.2.2--rc.5-1d7660" alt="DeepSeek Harness 0.2.2-rc.5"></a>
    <a href="https://pypi.org/project/skillnet-ai/"><img src="https://img.shields.io/badge/skillnet--ai-0.1.5-223744?logo=pypi&logoColor=white" alt="skillnet-ai 0.1.5"></a>
    <a href="https://arxiv.org/abs/2603.04448"><img src="https://img.shields.io/badge/arXiv-2603.04448-b31b1b?logo=arxiv&logoColor=white" alt="arXiv 2603.04448"></a>
    <a href="https://github.com/zjunlp/SkillNet-dsh/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-green.svg" alt="License: MIT"></a>
  </p>

  <p>
    <a href="#quick-start"><b>🚀 快速开始</b></a> &nbsp;·&nbsp;
    <a href="#workspace"><b>🧠 技能工作台</b></a> &nbsp;·&nbsp;
    <a href="http://skillnet.openkg.cn/"><b>🌐 SkillNet 平台</b></a> &nbsp;·&nbsp;
    <a href="https://www.npmjs.com/package/skillnet-dsh"><b>📦 npm</b></a> &nbsp;·&nbsp;
    <a href="https://arxiv.org/abs/2603.04448"><b>📄 论文</b></a> &nbsp;·&nbsp;
    <a href="./README.md"><b>🇬🇧 English</b></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Node.js-22.19%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22.19+">
    <img src="https://img.shields.io/badge/React%2019-61DAFB?logo=react&logoColor=black" alt="React 19">
    <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
    <img src="https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white" alt="Python 3.10+">
    <img src="https://img.shields.io/badge/Cordis-Plugin-4e7388" alt="Cordis Plugin">
  </p>

  <p>
    <b>SkillNet for DeepSeek Harness</b>（<code>skillnet-dsh</code>）是 ZJUNLP <a href="https://github.com/zjunlp/SkillNet"><b>SkillNet</b></a> 项目家族面向 DeepSeek Harness 的桌面插件，基于 <a href="https://pypi.org/project/skillnet-ai/"><code>skillnet-ai</code></a> 与 <a href="https://arxiv.org/abs/2603.04448">SkillNet 框架</a> 构建。
  </p>
</div>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/library-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/library-light.png">
    <img src="./docs/screenshots/v07/library-light.png" width="100%" alt="SkillNet 我的技能库与技能关系图">
  </picture>
</div>

<details>
<summary><b>📑 目录</b></summary>

- [📢 动态](#news)
- [🎯 为什么选择 SkillNet for DSH](#why)
- [🚀 快速开始](#quick-start)
- [🧠 技能工作台](#workspace)
- [💬 常见使用场景](#workflows)
- [🏗️ 工作原理与架构](#architecture)
- [📦 目录结构](#repository-layout)
- [❓ 常见问题](#faq)
- [🗺️ 路线图](#roadmap)
- [📄 引用](#citation)
- [🔗 相关项目](#related-projects)
- [🙏 致谢](#acknowledgements)
- [⚖️ 许可协议](#license)
- [🔐 隐私与本地数据](#privacy)
- [⭐ Star History](#star-history)

</details>

---

<span id="news"></span>

## 📢 动态

- **[2026-12]** 📦 **`skillnet-dsh` v0.7.2** 发布至 [npm](https://www.npmjs.com/package/skillnet-dsh) —— 新增技能库目录重连、按任务分组自定义模型接口、免密向量服务支持、创建记录草稿持续编辑、预览缓存 7 天自动清理、多版本 Python 并存检测，以及工作区与 Python 适配层模块化拆分。
- **[2026-12]** ✨ **v0.7.1** —— 包名与加载器标识统一为 `skillnet-dsh`，新增跨库直接加载、路由开关、4 阶段实时建图监控与自适应并发控制、应用内插件更新、常驻 Python 运行时及国内镜像回退。
- **[2026-11]** 🧭 **v0.7.0** —— 新增近 30 天使用情况统计、跨库快捷选技器及深浅主题界面打磨。
- **[2026-11]** 🔗 **v0.6.0** —— 支持多技能库路由、仅推荐模式、托管技能管理与建图断点续建。
- **[2026-11]** 🎉 **v0.5.0** —— SkillNet for DeepSeek Harness 首次公开发布。

---

<span id="why"></span>

## 🎯 为什么选择 SkillNet for DSH

当本地只有几个 `SKILL.md` 时，直接用文件夹管理就足够清晰。随着场景增多，技能积累到几十甚至上百个以后，哪些技能已安装、彼此如何搭配、对话时该选哪一个、以及如何把文档和对话沉淀为新技能，都很难再单靠记忆维护。

- 🗂️ **多技能库管理** —— 首次进入自动连接 DSH 个人技能目录（**我的技能库**），支持按项目或领域新建独立库、关联已有文件夹，目录移动后可重新连接。
- 🕸️ **关系图谱与源码溯源** —— 后台构建技能间的有向「可组合（`compose_with`）」与无向「相似（`similar_to`）」图谱，支持一跳/两跳视图、断点续建与行号直达 `SKILL.md` 原文（如 `L5`、`L7`）。
- 🧭 **对话内自动路由与快捷选用** —— 日常对话自动按任务匹配单库或跨库技能并以卡片展示；已有明确目标时，可在输入框旁跨库快捷加入草稿，无需复制到个人目录。
- 🔎 **发现官方公开技能** —— 直连 SkillNet 官方目录，支持按星标浏览、关键词与语义检索，安装前可完整预览说明、源码、脚本和评估，卸载后亦可随时恢复。
- ✍️ **多源技能创作与五维评估** —— 从需求描述、DSH 对话、任务记录、文档（Markdown / TXT / DOCX / PPTX / PDF）或 GitHub 仓库生成可编辑草稿，并从安全性、完整性、可执行性、成本意识与可维护性五个维度给出评级。
- 🔌 **默认复用 DSH 模型，无需额外主模型密钥** —— 直接使用 DSH 默认模型或指定对话的模型，同时也支持按任务配置自定义 OpenAI 兼容或 DeepSeek Messages 接口。
- 🎨 **原生桌面体验** —— 自动跟随 DSH 浅色/深色主题及中英文界面，所有凭据均安全保存在 DSH 凭据服务中。

<h5 align="center">⭐ 如果 SkillNet for DeepSeek Harness 对你有帮助，欢迎点一颗 Star 支持我们。</h5>

---

<span id="quick-start"></span>

## 🚀 快速开始

> [!IMPORTANT]
> 运行要求：DSH 版本须满足 `>=0.2.2-rc.1 <0.3.0`，本机需要 **Python 3.10 或更高版本**（也可由 `uv` 准备运行环境）。从源码构建与开发还需 **`Node.js >=22.19`**。

| 方式 | 准备条件 | 适用场景 |
| :--- | :--- | :--- |
| 📦 **[DSH 插件管理安装](#install-via-dsh)** *(推荐)* | 在 DSH 中输入 `skillnet-dsh` | 日常使用、图形化环境初始化与应用内更新 |
| 🐍 **[复用本机 Python 环境](#build-from-source)** | 启动 DSH 前设置 `DSH_SKILLNET_PYTHON` | 已有含 `skillnet-ai[ui,graph,dsh]==0.1.5` 的解释器，跳过自动安装 |
| 🛠️ **[从源码构建](#build-from-source)** | `npm ci && npm run build && npm pack` | 本地调试、贡献代码或自定义构建 |

<span id="install-via-dsh"></span>

### 📦 通过 DSH 插件管理安装

1. 在 DeepSeek Harness 中打开 **插件 → 添加插件**，输入 `skillnet-dsh`（或本地构建后目录的绝对路径）。
2. 点击 **立即启用**，随后从左侧栏进入 **SkillNet**。
3. 首次打开时，SkillNet 会检测 Python 并尝试加载 SDK 及所需组件。初始化向导显示 **开始安装** 时，选择下载源并点击该按钮。若提示缺少 Python，请安装 Python 3.10 或更高版本，再点击 **重新检测**。

**更新已安装的插件。** 通过包名安装的用户，可在 SkillNet 的 **设置 → 插件版本** 中点击 **检查更新**。出现兼容版本后点击 **立即更新**，完成后退出并重新打开 DSH。通过本地目录安装的用户，请更新该目录中的插件文件，再重启 DSH。

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/setup-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/setup-light.png">
    <img src="./docs/screenshots/v07/setup-light.png" width="460" alt="首次使用初始化向导">
  </picture>
</div>

> [!TIP]
> 首次下载依赖较慢时，可在向导中切换 **国内镜像**、展开 **安装日志** 排查代理设置，或通过 `DSH_SKILLNET_PYTHON` 复用本机已准备好的 Python 环境。

<span id="build-from-source"></span>

### 🛠️ 从源码构建或复用已有 Python 环境

<details>
<summary><b>源码构建与自定义解释器说明</b></summary>

```sh
git clone https://github.com/zjunlp/SkillNet-dsh.git
cd SkillNet-dsh
npm ci
npm run build
npm pack
```

可将构建后的仓库根目录或 `.tgz` 解压后的 `package/` 目录直接添加到 **DSH → 插件 → 添加插件**。

若本机已准备好包含 `skillnet-ai[ui,graph,dsh]==0.1.5` 的 Python 环境，可在启动 DSH 前设置环境变量 `DSH_SKILLNET_PYTHON` 指向该解释器路径。

</details>

---

<span id="workspace"></span>

## 🧠 技能工作台

插件在 DSH 左侧栏提供四个主视图，并在对话区原生扩展了路由结果卡片与快捷选技器：

| 入口 | 核心功能 |
| :--- | :--- |
| **我的技能库** | 管理个人库、独立库与外部关联目录；查看 `SKILL.md`；构建与浏览技能关系图；执行单条或批量质量评估；查看近 30 天使用情况。 |
| **发现** | 从 SkillNet 官方目录按星标浏览，或通过关键词/语义检索公开技能；安装前预览说明、源码与评估；将技能安装到任意库或恢复已移除技能。 |
| **创建** | 从需求描述、DSH 对话、任务记录、文档或 GitHub 仓库生成可编辑的 `SKILL.md` 草稿，并在同一条创建记录中持续编辑、评估与安装。 |
| **设置** | 配置向量模型并测试连接、检查网络与配额、配置 GitHub 镜像/令牌，以及按任务分组配置自定义模型接口。 |
| **对话集成** | 对话中自动触发单库/跨库技能路由（`skillnet_route`）并展示折叠卡片；在输入框旁跨库快捷选技并附加到草稿。 |

### 1. 组织本地技能与构建关系图

首次进入会自动连接 DSH 个人技能目录（显示为 **我的技能库**）。通过 **管理 → 新建技能库** 可按领域建立独立目录，也可关联本地已有技能文件夹。目录改名或移动后，在技能库面板点击目录提示旁的链接图标即可重新连接（移动托管库时请保留上一级的库标识文件）。

- **关系图谱与源码溯源**：点击 **建图 / 更新图谱**，分析本地技能之间的「可组合」与「相似」关系，并以一跳/两跳网图或列表呈现（首次建图会引导填写兼容 OpenAI Embeddings 的服务地址与模型名，验证连接通过后自动保存并继续建图）。点击连线可查看适用场景与说明，点击行号标签（如 `L5`、`L7`）可直接定位到 `SKILL.md` 对应原文。
- **实时进度与断点续建**：建图作为后台任务运行，支持查看 4 阶段实时进度、缓存复用与自适应并发状态；进度会持续保存，中途取消后可在 **建图记录** 中直接续建。

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/relation-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/relation-light.png">
    <img src="./docs/screenshots/v07/relation-light.png" width="100%" alt="关系详情与源码行号定位">
  </picture>
</div>

*选中任意节点或连线，即可查看技能画像、适用场景以及精确到行的 `SKILL.md` 源码溯源。*

<table align="center">
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/build-monitor-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/build-monitor-light.png">
        <img src="./docs/screenshots/v07/build-monitor-light.png" width="100%" alt="建图进度窗口">
      </picture>
      <br><b>建图进度</b><br>实时查看当前阶段、缓存复用与并发速度
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/build-history-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/build-history-light.png">
        <img src="./docs/screenshots/v07/build-history-light.png" width="100%" alt="建图记录">
      </picture>
      <br><b>建图记录</b><br>展开每次建图耗时与详情，中断后可直接继续
    </td>
  </tr>
</table>

### 2. 在对话中自动路由与快捷选用

- **自动路由**默认开启（可在顶栏随时开关）。在已建图的技能库中选技时，SkillNet 会先按任务检索相关技能，再沿关系图补充相似或可搭配的候选技能，由模型综合选用。你可以明确点名某个库，也可以让 SkillNet 自动挑库；明确要求跨库组合时，模型会根据各库当前的技能说明直接选择（不走单库图谱检索）。助手可按需推荐或加载所选技能，结果以紧凑卡片呈现在对话中。
- **快捷选用**：已有明确目标时，点击聊天输入框旁的选技按钮即可跨库检索并将技能加入当前草稿，无需复制到个人目录。

<table align="center">
  <tr>
    <td width="58%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/route-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/route-light.png">
        <img src="./docs/screenshots/v07/route-light.png" width="100%" alt="对话内路由结果卡片">
      </picture>
      <br><b>对话内路由卡片</b><br>展示匹配的技能来源、选用理由与加载状态
    </td>
    <td width="42%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/quick-picker-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/quick-picker-light.png">
        <img src="./docs/screenshots/v07/quick-picker-light.png" width="100%" alt="输入框快捷选技">
      </picture>
      <br><b>输入框快捷选技</b><br>按技能库筛选并直接加入当前对话草稿
    </td>
  </tr>
</table>

### 3. 发现、预览与恢复公开技能

**发现**页直连 SkillNet 官方目录，默认按来源仓库星标浏览：

- **关键词检索**：输入技能名称或术语，默认按相关度排序，也可切换按星标或最近更新排序。
- **语义检索**：用自然语言描述任务，按相似度排序（默认阈值 `0.70`），单次最多返回 100 项并在本地分页展示；浏览与两种检索模式均按每页 18 项展示。
- **预览、安装与恢复**：点击 **查看** 可阅读技能说明、`SKILL.md` 源码、附带文件及已有质量评估；选择 **安装** 后可指定目标技能库并确认安装。普通预览缓存会在闲置 7 天后自动清理；已卸载的技能可在 **管理 → 已移除技能** 中恢复。

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/discover-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/discover-light.png">
    <img src="./docs/screenshots/v07/discover-light.png" width="100%" alt="发现页公开技能目录">
  </picture>
</div>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/package-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/package-light.png">
    <img src="./docs/screenshots/v07/package-light.png" width="75%" alt="安装前预览技能包的说明与脚本">
  </picture>
</div>

### 4. 创建技能与质量评估

- **多源创作与持续编辑**：在 **创建** 页从 **需求描述**、**DSH 对话**、**任务记录**、**文档**（`Markdown` / `TXT` / `DOCX` / `PPTX` / `PDF`）或 **GitHub 仓库** 生成技能草稿。安装前可在弹窗中直接编辑 `SKILL.md`，保存后可随时从同一条创建记录继续修改、评估或安装。如果另一窗口已保存修改，请先复制当前编辑内容，重新打开草稿后合并修改。
- **五维质量评估**：点击 **评估草稿** 或对已有技能发起评估，查看 *安全性*、*完整性*、*可执行性*、*成本意识* 与 *可维护性* 五项评级；SDK 会在评估时扫描提示注入风险，并将发现列入报告。也可点击列表右上角的 **批量评估**，评估整个技能库。

<table align="center">
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/create-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/create-light.png">
        <img src="./docs/screenshots/v07/create-light.png" width="100%" alt="创建技能">
      </picture>
      <br><b>创建技能</b><br>从需求、对话、文档或代码仓库生成可编辑草稿
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/evaluation-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/evaluation-light.png">
        <img src="./docs/screenshots/v07/evaluation-light.png" width="100%" alt="安全检查与质量评估">
      </picture>
      <br><b>检查与评估</b><br>查看安全风险提示、五维评级并支持整库批量评估
    </td>
  </tr>
</table>

### 5. 使用情况与设置

- **使用情况**：查看近 30 天内的技能活动（推荐、加载与加入草稿均计入活动）、各技能活动次数、建图覆盖率、评估覆盖率以及长期无活动记录的技能。
- **设置**：在 **向量模型** 中配置兼容 OpenAI Embeddings API 的服务地址和模型名称（免密服务可将密钥留空）并点击 **测试连接**；顶部可诊断网络与配额；在 **高级设置** 中可配置 GitHub 下载镜像/令牌及按任务分组的自定义模型接口，各组设置可独立保存或取消。

<table align="center">
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/usage-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/usage-light.png">
        <img src="./docs/screenshots/v07/usage-light.png" width="100%" alt="使用情况">
      </picture>
      <br><b>使用情况</b><br>近 30 天技能活动、建图与评估覆盖率一览
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/screenshots/v07/settings-dark.png">
        <source media="(prefers-color-scheme: light)" srcset="./docs/screenshots/v07/settings-light.png">
        <img src="./docs/screenshots/v07/settings-light.png" width="100%" alt="设置页面">
      </picture>
      <br><b>设置</b><br>向量模型配置、网络诊断、镜像与按任务自定义接口
    </td>
  </tr>
</table>

---

<span id="workflows"></span>

## 💬 常见使用场景

| 场景 | 在 DSH 中的做法或提问示例 | 背后能力 |
| :--- | :--- | :--- |
| **单库选技** | 「用报表分析库帮我检查这份 CSV 的异常值。」 | 图谱增强检索 + `skillnet_route` |
| **跨库组合选技** | 「从报表分析库和绘图库选技能，先核对数据，再生成图表。」 | 跨库路由（`libraryScope=combine`） |
| **手动选用指定技能** | 点击对话输入框旁的选技按钮，直接选中任意库中的技能 | 跨库快捷选技器 |
| **把对话沉淀为技能** | 在 **创建 → DSH 对话** 中选择会话，生成并微调 `SKILL.md` | `skillnet_create` + 可编辑草稿记录 |
| **批量评估或排查闲置技能** | 点击 **批量评估**，或在 **使用情况** 中查看未建图/长期无活动的技能 | `skillnet_evaluate` + 30 天活动统计 |
| **检索并检查公开技能** | 在 **发现 → 语义** 中描述任务，先查看源码与脚本再决定安装 | `skillnet_search` + `skillnet_inspect` |

---

<span id="architecture"></span>

## 🏗️ 工作原理与架构

```text
DeepSeek Harness 宿主（Cordis 运行时）
 ├─ React 侧边栏面板与对话扩展     client/entry.tsx  ──► 打包为 src/panel.js
 ├─ Node 插件服务与工具注册        src/index.js + src/workspace.js + src/workspace/*
 └─ 常驻 Python 工作进程           python/worker.py  ──► skillnet-ai==0.1.5 + <技能库>/.skillnet/
```

插件直接运行在 DSH 宿主内，无需单独启动 Web 服务。`src/index.js` 负责向 DSH 注册服务、HTTP 接口与 Agent 工具，`src/workspace.js` 组合技能库连接、配置、后台作业与路由模块；Python 侧由常驻的 `python/worker.py` 调用 `skillnet-ai` SDK，并通过宿主协议默认复用 DSH 当前模型。

### 模型角色与接口协议

| 能力 | 默认模型 | 可选自定义接口 | 是否需要向量模型 |
| :--- | :--- | :--- | :---: |
| **发现、预览、安装、快捷选技** | 无需模型 | — | 否 |
| **构建关系图（`analyze`）** | DSH 默认模型或所选对话模型 | OpenAI Chat Completions API（*自定义分析模型*） | **是** |
| **创建技能与质量评估** | DSH 默认模型或所选对话模型 | OpenAI Chat Completions API（*自定义分析模型*） | 否 |
| **对话路由（已建图）** | 当前对话所使用的 DSH 模型 | DeepSeek Messages API（*技能路由*） | **是** |
| **对话路由（未建图 / 跨库）** | 当前对话所使用的 DSH 模型 | DeepSeek Messages API（*技能路由*） | 否 |

> [!NOTE]
> 接口地址与模型名称在首次配置时为空，已保存或通过 SDK 配置的值会回显在对应输入框中；若自定义分析模型仅配置了密钥，输入框下方会提示 SDK 实际生效的默认值。切换到其他模型服务时，请填写新服务的 API 密钥。

<details>
<summary><b>注册到 DSH 的 Agent 工具与内置技能</b></summary>

| 名称 | 作用 |
| :--- | :--- |
| `skillnet_route`、`skillnet_route_continue` | 为当前对话在单库或跨库中路由、加载或继续执行已选技能。 |
| `skillnet_search`、`skillnet_inspect`、`skillnet_library` | 检索公开目录、暂存预览技能包、列出本地及 DSH 原生技能。 |
| `skillnet_workspaces` | 列出已连接的本地技能库及其 ID。 |
| `skillnet_create`、`skillnet_evaluate` | 启动可取消的 DSH 后台任务以创建技能草稿或进行五维质量评估。 |
| `skillnet_analyze`、`skillnet_analyze_submit` | 对话驱动的分步建图工具。 |
| `skillnet-discovery` *(内置运行时技能)* | 指导 Agent 安全搜索、预览并在安装后通过原生工具加载公开技能。 |

</details>

---

<span id="repository-layout"></span>

## 📦 目录结构

| 路径 | 内容说明 |
| :--- | :--- |
| [`src/`](src/) | 插件主入口（`index.js`）、运行时初始化、应用内更新、目录检索、预览缓存及打包产物（`panel.js`） |
| [`src/workspace/`](src/workspace/) | 模块化工作区服务：`connections`（库连接）、`settings`（设置）、`jobs`（后台任务）、`routing`（路由）、`requests`（请求校验）、`state`（状态存储） |
| [`client/`](client/) | React 19 + TypeScript 侧边栏工作台（`entry.tsx`）、对话卡片与快捷选技（`chat/`）、样式（`styles/`）及上游工作台同步代码（`upstream/`） |
| [`python/`](python/) | 常驻 Python Worker（`worker.py`）、宿主协议适配、建图、向量调用、文档预览、环境诊断与 GitHub 下载 |
| [`locale/`](locale/) | 英文（`en.json`）与简体中文（`zh.json`）界面及错误文案 |
| [`scripts/`](scripts/) | 前端构建脚本（`build.mjs`）、语法检查（`check.mjs`）、主题脚本与展示截图脚本 |
| [`test/`](test/) | Node（`*.test.js`）与 Python（`*_test.py`）自动化测试 |
| [`docs/`](docs/) | 深浅主题 Logo（`assets/`）与 v0.7 深浅双主题界面截图（`screenshots/v07/`） |

### 本地开发与验证

请使用 **Node.js >= 22.19** 与已激活的 **Python 3.10+** 虚拟环境。修改 `client/` 下的前端源码后，请重新构建并将生成的 `src/panel.js` 一同提交，使 DSH 可直接加载源码检出。

```powershell
npm ci
python -m pip install -r requirements.txt
npm run typecheck
npm run build
npm run check
npm test
python -m unittest discover -s test -p "*_test.py"
```

---

<span id="faq"></span>

## ❓ 常见问题

- **安装后侧边栏没有出现 SkillNet？**
  请确认在 DSH 插件页已点击 **立即启用**，并刷新界面或重启一次 DSH。
- **初始化下载依赖较慢或失败？**
  建议在初始化页切换 **国内镜像**，也可展开 **安装日志** 排查代理问题，或通过 `DSH_SKILLNET_PYTHON` 指定本机已安装 `skillnet-ai[ui,graph,dsh]==0.1.5` 的 Python 环境。
- **发现页偶发超时或 GitHub 下载受限？**
  可点击列表右上角 **刷新** 或尝试关键词检索；频繁下载建议在 **设置 → 高级设置** 中配置 GitHub 访问令牌或下载镜像。
- **未建图时可以使用自动路由吗？**
  可以。没有可用的关系图时，自动路由会根据库中当前的技能说明进行匹配；你也可以在聊天输入框旁手动选用技能。

---

<span id="roadmap"></span>

## 🗺️ 路线图

- [x] 多技能库管理、目录断链重连，以及带 `SKILL.md` 行号溯源的一跳/两跳技能关系图。
- [x] 后台关系建图、4 阶段实时监控、自适应并发控制与断点续建记录。
- [x] 对话内单库/跨库自动路由、结果卡片与输入框快捷选技器。
- [x] 官方目录发现（关键词 + 语义检索）、安装前预览（7 天自动清理缓存）与已移除技能恢复。
- [x] 多源技能创作（需求、对话、日志、文档、GitHub）、草稿持续编辑与五维/批量质量评估。
- [x] 应用内更新、近 30 天使用情况统计与按任务分组自定义模型/免密向量配置。
- [ ] 跟进 DeepSeek Harness 后续版本的兼容适配。

---

<span id="citation"></span>

## 📄 引用

如果 SkillNet 或本插件对你的研究或智能体工作流有帮助，欢迎引用 [SkillNet 论文](https://arxiv.org/abs/2603.04448)：

```bibtex
@article{liang2026skillnet,
  title={{SkillNet}: Create, Evaluate, and Connect {AI} Skills},
  author={Liang, Yuan and Zhong, Ruobin and Xu, Haoming and Jiang, Chen and Zhong, Yi and Fang, Runnan and Gu, Jia-Chen and Deng, Shumin and Yao, Yunzhi and Wang, Mengru and others},
  journal={arXiv preprint arXiv:2603.04448},
  year={2026}
}
```

---

<span id="related-projects"></span>

## 🔗 相关项目

- **[zjunlp/SkillNet](https://github.com/zjunlp/SkillNet)** —— SkillNet 核心项目、`skillnet-ai` Python SDK/CLI、SkillNet-Gym 基准、SkillNet-Fabric 路由及本地浏览器界面。
- **[SkillNet 在线平台](http://skillnet.openkg.cn/)** —— 收录 50 万+ GitHub 技能的公开检索平台、精选技能集合与交互式演示。
- **[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)** —— 基于“一切皆插件”架构的开源 Agent 执行宿主框架。

---

<span id="acknowledgements"></span>

## 🙏 致谢

SkillNet for DeepSeek Harness 基于 [SkillNet](https://github.com/zjunlp/SkillNet) 构建（侧边栏工作台适配自 [`client/upstream/UPSTREAM.json`](client/upstream/UPSTREAM.json) 记录的上游版本），运行在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 与 [Cordis](https://github.com/cordiverse/cordis) 之上，第三方图标与许可声明见 [NOTICE](NOTICE)。感谢所有参与开发与测试的贡献者。

---

<span id="license"></span>

## ⚖️ 许可协议

本项目采用 [MIT License](LICENSE) 开源，第三方依赖与上游声明见 [NOTICE](NOTICE)。

---

<span id="privacy"></span>

## 🔐 隐私与本地数据

- **凭据隔离**：所有模型 API 密钥与 GitHub 令牌均仅保存在 DeepSeek Harness 凭据服务中。
- **不破坏本地资产**：断开技能库或卸载插件不会删除你的本地技能文件或历史分析数据。

<details>
<summary><b>默认本地存储位置</b></summary>

| 数据项 | 路径 |
| :--- | :--- |
| 我的技能库（DSH 个人技能） | `DSH_HOME/skills/` |
| 独立技能库 | `DSH_HOME/skillnet/libraries/<库名>/skills/` |
| 插件配置、任务与使用记录 | `DSH_HOME/skillnet/` |
| 关系图谱快照与缓存 | `<技能库目录>/.skillnet/` |

</details>

---

<span id="star-history"></span>

## ⭐ Star History

<p align="center">
  <a href="https://github.com/zjunlp/SkillNet-dsh"><img src="https://img.shields.io/github/stars/zjunlp/SkillNet-dsh?style=social" alt="GitHub Stars"></a>
</p>

<div align="center">
  <a href="https://star-history.com/#zjunlp/SkillNet-dsh&Date"><img src="https://api.star-history.com/svg?repos=zjunlp/SkillNet-dsh&type=Date" width="70%" alt="Star history chart"></a>
</div>

<div align="center">
  <br>
  <a href="#top">↑ 返回顶部</a>
</div>
