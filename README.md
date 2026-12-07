<a id="top"></a>

<div align="center">

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/skillnet-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/skillnet-logo-light.png">
    <img src="./docs/assets/skillnet-logo-light.png" alt="SkillNet" width="280">
  </picture>
</p>

<h1>SkillNet for DeepSeek Harness</h1>

<p>
  <strong>将 SkillNet 引入 DeepSeek Harness，在桌面端完成本地技能的组织、关系分析、对话调用与持续沉淀。</strong>
</p>

<p>
  <a href="https://www.npmjs.com/package/skillnet-dsh/v/0.7.2"><img src="https://img.shields.io/badge/npm-0.7.2-078b6b.svg" alt="skillnet-dsh 0.7.2 on npm"></a>
  <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/DSH-0.2.2--rc.5-1d7660.svg" alt="DeepSeek Harness 0.2.2-rc.5"></a>
  <a href="https://github.com/zjunlp/SkillNet"><img src="https://img.shields.io/badge/skillnet--ai-0.1.5-223744.svg" alt="skillnet-ai 0.1.5"></a>
  <a href="https://github.com/zjunlp/SkillNet-dsh/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-4e7388.svg" alt="MIT License"></a>
</p>

<p>
  <strong>简体中文</strong> &nbsp;|&nbsp; <a href="#english">English ↓</a>
</p>

<p>
  <a href="#项目背景">项目背景</a> &nbsp;|&nbsp;
  <a href="#快速安装">快速安装</a> &nbsp;|&nbsp;
  <a href="#工作流程">工作流程</a> &nbsp;|&nbsp;
  <a href="#模型与数据">模型与数据</a> &nbsp;|&nbsp;
  <a href="#常见问题">常见问题</a> &nbsp;|&nbsp;
  <a href="#开发与许可">开发与许可</a>
</p>

<br>

<img src="./docs/screenshots/v07/library-light.png" alt="SkillNet 我的技能库与技能关系图" width="100%">

</div>

---

## 项目背景

当本地只有几个 `SKILL.md` 时，直接用文件夹管理就足够清晰。随着使用场景增多，技能积累到几十甚至上百个以后，很多问题会逐渐浮现：哪些技能已经安装、彼此之间如何配合、对话时该调用哪一个，以及怎样把现成的文档和对话整理为可复用的技能，都很难再单靠记忆维护。

**SkillNet for DeepSeek Harness** 将 [SkillNet](https://github.com/zjunlp/SkillNet) 的完整工作流直接融入 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 桌面端。插件适配浅色与深色主题及中英文界面，默认使用 DSH 提供的模型，无需单独启动 Web 服务，也不必额外配置主模型密钥。

---

## 快速安装

- **环境要求**。DSH 版本须满足 `>=0.2.2-rc.1 <0.3.0`。本机需要 Python 3.10 或更高版本，也可由 `uv` 准备运行环境。

1. 在 DSH 中打开 **插件 → 添加插件**，输入 `skillnet-dsh`（或本地插件目录的绝对路径）。
2. 点击 **立即启用**，随后从左侧栏进入 **SkillNet**。
3. 首次打开时，SkillNet 会检测 Python 并尝试加载 SDK 及所需组件。初始化向导显示 **开始安装** 时，选择下载源并点击该按钮。若提示缺少 Python，请安装 Python 3.10 或更高版本，再点击 **重新检测**。

**更新已安装的插件**。通过包名安装的用户，可在 SkillNet 的 **设置 → 插件版本** 中点击 **检查更新**。出现兼容版本后点击 **立即更新**，完成后退出并重新打开 DSH。通过本地目录安装的用户，请更新该目录中的插件文件，再重启 DSH。

<div align="center">
  <img src="./docs/screenshots/v07/setup-light.png" alt="首次使用初始化向导" width="460">
</div>

<details>
<summary>从源码构建或复用本机已有 Python 环境</summary>

```sh
npm ci
npm run build
npm pack
```

可将构建后的仓库根目录或 `.tgz` 解压后的 `package` 目录直接添加到 DSH。若本机已准备好包含 `skillnet-ai[ui,graph,dsh]==0.1.5` 的 Python 环境，可在启动 DSH 前设置环境变量 `DSH_SKILLNET_PYTHON` 指向该解释器路径。

</details>

---

## 工作流程

### 1. 组织本地技能与构建关系图

首次进入会自动连接 DSH 个人技能目录（显示为 **我的技能库**）。需要按领域或项目区分时，可通过 **管理 → 新建技能库** 创建独立目录，或关联本地已有技能文件夹。目录改名或移动后，在技能库面板点击目录提示旁的链接图标，选择新的技能目录。托管库移动时请一并保留上一级的库标识文件。

- **关系图谱与源码溯源**：点击 **建图 / 更新图谱**，分析本地技能之间的「可组合」与「相似」关系，并以一跳 / 两跳网图或列表呈现。点击连线可查看适用场景与说明，点击行号标签（如 `L5`、`L7`）可直接定位到 `SKILL.md` 对应原文。
- **实时进度与断点续建**：建图在后台运行，支持查看分阶段实时进度与并发状态；进度会持续保存，中途取消后可在 **建图记录** 中从已保存进度继续。

<img src="./docs/screenshots/v07/relation-light.png" alt="关系详情与源码行号定位" width="100%">

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="./docs/screenshots/v07/build-monitor-light.png" alt="建图进度窗口">
      <br><sub><b>建图进度</b>：实时查看当前阶段、缓存复用与并发速度</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="./docs/screenshots/v07/build-history-light.png" alt="建图记录">
      <br><sub><b>建图记录</b>：展开每次建图耗时与详情，中断后可直接继续</sub>
    </td>
  </tr>
</table>

### 2. 在对话中自动路由与快捷选用

技能组织好之后，可以在日常对话中自然地投入使用：

- **自动路由**默认开启。在一个技能库中选技时，如果关系图可用，SkillNet 会先按任务检索相关技能，再沿图补充相似或可搭配的技能，由模型从中选用。你可以指定技能库，也可以让 SkillNet 选择合适的库。明确要求跨库组合时，例如「从报表分析库和绘图库选技能，先检查数据，再生成图表」，模型会根据各库当前的技能说明选择。助手可以推荐或加载所选技能，结果显示在对话卡片中。
- **快捷选用**：已有明确目标时，点击聊天输入框旁的选技按钮即可跨库检索并将技能加入当前草稿，无需复制到个人目录。

<table>
  <tr>
    <td width="58%" align="center" valign="top">
      <img src="./docs/screenshots/v07/route-light.png" alt="对话内路由结果卡片">
      <br><sub><b>对话内路由卡片</b>：展示匹配的技能来源、摘要与加载状态</sub>
    </td>
    <td width="42%" align="center" valign="top">
      <img src="./docs/screenshots/v07/quick-picker-light.png" alt="输入框快捷选技">
      <br><sub><b>输入框快捷选技</b>：按技能库筛选并直接加入当前对话</sub>
    </td>
  </tr>
</table>

### 3. 发现、安装与恢复公开技能

**发现** 页从 SkillNet 官方目录加载技能，默认按仓库星标浏览。输入技能名或术语可用**关键词**检索，结果默认按相关度排序，也可选星标或最近更新。用一句话描述任务时可切换到**语义**检索，按相似度排序，默认阈值为 0.70。浏览和两种检索都按每页 18 项展示。语义检索一次最多返回 100 项，翻页时直接展示本次检索的结果。

- **预览与安装**。选择 **查看** 可阅读技能说明、`SKILL.md` 源码、附带文件和已有的质量评估。选择 **安装**，再选择目标技能库并 **确认安装**。普通预览缓存会在闲置七天后自动清理。
- **恢复技能**：卸载后的技能可在 **管理 → 已移除技能** 中恢复。

<img src="./docs/screenshots/v07/discover-light.png" alt="发现页公开技能目录" width="100%">

<img src="./docs/screenshots/v07/package-light.png" alt="安装前预览技能包的说明与脚本" width="65%">

### 4. 创建技能与质量评估

遇到值得复用的工作流或参考资料，可以在 **创建** 页从 **需求描述**、**DSH 对话**、**任务记录**、**文档**（Markdown / TXT / DOCX / PPTX / PDF）或 **GitHub 仓库** 生成技能草稿。

安装前可在弹窗内直接编辑 `SKILL.md`。保存后可从同一条创建记录继续编辑、评估或安装该版本。如果另一窗口已保存修改，请先复制当前编辑内容，重新打开草稿后合并修改。点击 **评估草稿** 可查看安全性、完整性、可执行性、成本意识和可维护性五项评级。SDK 会在评估时扫描提示注入风险，并将发现列入报告。也可以在技能列表右上角点击 **批量评估**，评估整个技能库。

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="./docs/screenshots/v07/create-light.png" alt="创建技能">
      <br><sub><b>创建技能</b>：从对话、文档或代码仓库生成可编辑草稿</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="./docs/screenshots/v07/evaluation-light.png" alt="安全检查与质量评估">
      <br><sub><b>检查与评估</b>：查看安全提醒与五维质量报告</sub>
    </td>
  </tr>
</table>

### 5. 使用情况与设置

- **使用情况**：打开 **使用情况** 可查看近 30 天的技能活动和各技能的活动次数。每次推荐、加载或加入对话草稿均计入活动。此页还列出建图覆盖率、评估覆盖率和长期无活动记录的技能。
- **设置**。在 **向量模型** 中填写兼容 OpenAI Embeddings API 的服务地址和模型名称，按服务要求填写 API 密钥。保存后可 **测试连接**。页面顶部可检查网络与配额，高级设置中可配置 GitHub 下载镜像。各组设置可分别保存或取消。
- **自定义模型接口**。默认使用 DSH 模型。在 **高级设置 → 自定义模型接口** 中，**建图、创建与评估** 使用兼容 OpenAI Chat Completions API 的接口，在任务中选择 **自定义分析模型** 即可使用。**技能路由** 的自定义接口需兼容 DeepSeek Messages API。对话中的技能路由默认使用当前对话的模型。

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="./docs/screenshots/v07/usage-light.png" alt="使用情况">
      <br><sub><b>使用情况</b>：近 30 天的技能活动与建图、评估覆盖率</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="./docs/screenshots/v07/settings-light.png" alt="设置页面">
      <br><sub><b>设置</b>：常用向量模型集中配置，高级选项按需展开</sub>
    </td>
  </tr>
</table>

<details>
<summary>查看浅色与深色主题对照</summary>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/v07/library-light.png" alt="浅色主题">
      <br><sub>浅色主题</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/v07/library-dark.png" alt="深色主题">
      <br><sub>深色主题</sub>
    </td>
  </tr>
</table>

</details>

---

## 模型与数据

- **模型复用**：使用 DSH 默认模型，也可选择某个对话的模型，无需另填模型 API 密钥。
- **接口地址与模型名称**。首次配置时输入框为空。已保存或通过 SDK 配置的值会显示在对应字段中。自定义分析模型仅配置了密钥时，字段下方会注明 SDK 实际使用的默认值。切换到另一模型服务时，请填写该服务的密钥。
- **向量模型**用于建图和基于图谱的路由检索。首次点击 **建图 / 更新图谱** 时，填写服务的基础地址（如 `https://example.com/v1`）和模型名称。免密服务可将密钥留空。连接验证成功后，SkillNet 会保存配置并继续建图。发现、安装、创建、评估以及未建图时的自动路由均不依赖向量模型。
- **凭据与本地文件**：所有密钥均保存在 DSH 凭据服务中。断开技能库或卸载插件不会删除你本地的技能文件与分析数据。

<details>
<summary>默认本地存储位置</summary>

| 数据项 | 路径 |
| :--- | :--- |
| 我的技能库（DSH 个人技能） | `DSH_HOME/skills/` |
| 独立技能库 | `DSH_HOME/skillnet/libraries/<库名>/skills/` |
| 插件配置、任务与使用记录 | `DSH_HOME/skillnet/` |
| 关系图谱快照与缓存 | 对应技能目录下的 `.skillnet/` |

</details>

---

## 常见问题

- **安装后侧边栏没有出现 SkillNet？**
  请确认在 DSH 插件页已点击 **立即启用**，并刷新界面或重启一次 DSH。
- **初始化下载依赖较慢或失败？**
  可在初始化页切换 **国内镜像**，也可展开 **安装日志** 排查代理问题，或通过 `DSH_SKILLNET_PYTHON` 指定本机已准备好的 Python 环境。
- **发现页偶发超时或 GitHub 下载受限？**
  可点击列表右上角 **刷新** 或尝试关键词检索；频繁下载建议在 **设置 → 高级设置** 中配置 GitHub 访问令牌或下载镜像。
- **未建图时可以使用自动路由吗？**
  可以。没有可用的关系图时，自动路由会根据库中当前的技能说明选择。你也可以在聊天输入框旁手动选用技能。

---

## 开发与许可

DSH 的服务和工具从 `src/index.js` 注册。`src/workspace.js` 将 `src/workspace/` 下的技能库连接、设置、任务和路由组合起来。SDK 操作从 `python/worker.py` 分发。

React 面板入口是 `client/entry.tsx`。聊天工具卡片和快捷技能选择器在 `client/chat/`，面板样式在 `client/styles/`，适配过的上游工作台在 `client/upstream/`。修改前端后运行构建，并将生成的 `src/panel.js` 一同提交，让 DSH 能直接加载源码检出。

使用 Node.js 22.19 或更高版本，并在已激活的 Python 3.10+ 虚拟环境中运行以下命令。

```powershell
npm ci
python -m pip install -r requirements.txt
npm run typecheck
npm run build
npm run check
npm test
python -m unittest discover -s test -p "*_test.py"
```

- 上游项目：[zjunlp/SkillNet](https://github.com/zjunlp/SkillNet)，工作台前端版本见 [UPSTREAM.json](https://github.com/zjunlp/SkillNet-dsh/blob/main/client/upstream/UPSTREAM.json)。
- 本项目采用 [MIT License](https://github.com/zjunlp/SkillNet-dsh/blob/main/LICENSE) 开源，第三方声明见 [NOTICE](https://github.com/zjunlp/SkillNet-dsh/blob/main/NOTICE)。

---
---

<a id="english"></a>

<div align="center">

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/skillnet-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/skillnet-logo-light.png">
    <img src="./docs/assets/skillnet-logo-light.png" alt="SkillNet" width="240">
  </picture>
</p>

<h2>SkillNet for DeepSeek Harness (English)</h2>

<p>
  <strong>Bring SkillNet into DeepSeek Harness to organize local skills, map relationships, invoke them in chat, and author new ones from existing work.</strong>
</p>

<p>
  <a href="#top">简体中文 ↑</a> &nbsp;|&nbsp; <strong>English</strong>
</p>

<p>
  <a href="#background">Background</a> &nbsp;|&nbsp;
  <a href="#installation">Installation</a> &nbsp;|&nbsp;
  <a href="#workflow">Workflow</a> &nbsp;|&nbsp;
  <a href="#models--data">Models &amp; Data</a> &nbsp;|&nbsp;
  <a href="#faq">FAQ</a> &nbsp;|&nbsp;
  <a href="#development--license">Development</a>
</p>

</div>

---

### Background

A small folder of `SKILL.md` files is easy to maintain by hand. Once your collection grows to dozens or hundreds of skills across different projects, it becomes harder to keep track of what is installed, see which skills work together, pick the right one in chat, or turn proven documents and conversations into reusable skills.

**SkillNet for DeepSeek Harness** integrates [SkillNet](https://github.com/zjunlp/SkillNet) directly into the [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) desktop app. It follows the host light / dark theme and language settings and uses a model provided by DSH by default. You can select the default model or a conversation’s model without supplying a separate API key.

---

### Installation

- **Requirements**. Use a DSH version that satisfies `>=0.2.2-rc.1 <0.3.0`. Install Python 3.10 or later, or use `uv` to provision the runtime.

1. Open **Plugins → Add plugin** in DSH and enter `skillnet-dsh` (or the absolute path to a local checkout).
2. Enable the plugin and open **SkillNet** from the sidebar.
3. On first launch, SkillNet detects Python and tries to load the SDK and its required components. If the wizard offers **Start setup**, choose a package index and select that button. If it reports that Python is missing, install Python 3.10 or later and select **Check again**.

**Updating an installed plugin**. If you installed by package name, open **Settings → Plugin version** in SkillNet and select **Check for updates**. When a compatible release is available, select **Update now**. Quit and reopen DSH after the update finishes. For a local directory installation, update the plugin files in that directory and restart DSH.

<details>
<summary>Build from source or reuse an existing Python environment</summary>

```sh
npm ci
npm run build
npm pack
```

Add either the built repository root or the extracted `package` directory from the `.tgz` archive to DSH. To reuse an existing interpreter with `skillnet-ai[ui,graph,dsh]==0.1.5`, set `DSH_SKILLNET_PYTHON` before launching DSH.

</details>

---

### Workflow

#### 1. Organize Local Skills & Build Relationship Graphs

On first launch, SkillNet connects to your DSH personal skill folder (**My Library**). Under **Manage**, you can create separate libraries by topic or link existing local folders. If a folder moves, use the link icon beside the directory warning in **My Library** to select its new skills directory. For managed libraries, move the parent folder with its library manifest.

- **Relationship graph & source links**: Click **Build / Update graph** to analyze *compose* and *similar* relationships in 1-hop / 2-hop graph or table views. Select an edge to inspect scenarios and click line chips (`L5`, `L7`) to jump directly into `SKILL.md`.
- **Live progress & resumable builds**: Graph builds run in the background with a live 4-stage monitor; progress is saved continuously so cancelled runs can resume from **Build history**.

#### 2. Auto-Routing & Quick Selection in Chat

- **Automatic routing** is enabled by default. When routing within a library with a usable skill graph, SkillNet finds skills relevant to the task and follows links to add similar or complementary skills. The model chooses from those candidates. You can name a library or let SkillNet choose one. If you ask to combine skills across libraries, for example, “Use the reporting and charting libraries to check the data and plot the results,” the model uses the current skill descriptions from those libraries. The assistant can recommend or load the selected skills. The selection appears in a card in the conversation.
- **Quick picker**: Click the picker next to the chat composer to search across libraries and attach skills directly to your draft without copying files into your personal folder.

#### 3. Discover, Install & Restore Public Skills

- Browse the official SkillNet catalog by repository stars or use **Keyword** to search for a skill name or term. Keyword results default to relevance and can also be sorted by stars or recent updates. Choose **Semantic** for a task description to see results in similarity order with a default threshold of 0.70. Browsing and both search modes show 18 results per page. Semantic search retrieves up to 100 matches and pages through them locally.
- Click **View** to inspect formatted instructions, raw `SKILL.md`, bundled scripts, and catalog evaluations before installing. Select **Install**, choose a library, and select **Confirm installation**. Ordinary previews expire after seven days of inactivity. Recover removed packages from **Manage → Removed skills**.

#### 4. Author New Skills & Evaluate Quality

- Generate editable `SKILL.md` drafts from prompts, DSH conversations, task logs, documents (Markdown / TXT / DOCX / PPTX / PDF), or GitHub repositories. Reopen the creation record to edit, evaluate, or install the saved draft. If another window has saved changes, copy your edits, reopen the draft, and merge them.
- Run a quality evaluation for one skill or use **Batch evaluation** for a library. The report covers *Safety*, *Completeness*, *Executability*, *Cost Awareness*, and *Maintainability*. During evaluation the SDK scans for prompt injection and includes any findings in the report.

#### 5. Usage & Settings

- **Usage**: View skill activity over the last 30 days, including recommendations, loads, and additions to conversation drafts. The report also shows graph and evaluation coverage and skills with no recorded activity.
- **Settings**. Under **Embedding model**, enter the base URL and model name of an OpenAI Embeddings-compatible service. Add an API key if the service requires one. Save and select **Test connection**. Use the check at the top of the page to inspect network access and quotas. GitHub download mirrors are under **Advanced settings**. Each group can be saved or canceled separately.
- **Custom model endpoints**. Tasks use a DSH model by default. Under **Advanced settings → Custom model endpoints**, configure an OpenAI Chat Completions-compatible endpoint for **Graph building, creation, and evaluation**, then select **Custom analysis model** in the task. The custom **Skill routing** endpoint must support the DeepSeek Messages API. Routing in a chat uses that chat’s model by default.

---

### Models & Data

- **Host model reuse**: Uses the DSH default model or the model of a selected conversation without a separate model API key.
- **Endpoint URLs and model names**. These fields start empty and display values saved in the plugin or supplied through the SDK. If only an analysis API key is set, a note beneath each field shows the default the SDK will use. When switching model services, enter the key for the new service.
- **Embedding model**: SkillNet uses this model to build relationship graphs and retrieve skills when routing with a graph. On first use, choose **Build / Update graph** and enter the base URL (for example, `https://example.com/v1`) and model name. Leave the API key blank for a service that allows anonymous requests. After a successful connection test, SkillNet saves the settings and continues building the graph. Discovery, installation, authoring, evaluation, and routing without a graph work without an embedding model.
- **Credentials & local files**: Secrets are stored only in the DSH credential service. Disconnecting a library or uninstalling the plugin never deletes your local skill files or analysis data.

<details>
<summary>Default local storage locations</summary>

| Data | Path |
| :--- | :--- |
| Personal library | `DSH_HOME/skills/` |
| Standalone libraries | `DSH_HOME/skillnet/libraries/<name>/skills/` |
| Plugin settings, jobs & usage | `DSH_HOME/skillnet/` |
| Graph snapshots & caches | `<library-dir>/.skillnet/` |

</details>

---

### FAQ

- **SkillNet does not appear in the sidebar**: Verify that the plugin is enabled in DSH **Plugins**, then reload or restart DSH.
- **Initial dependency setup is slow or fails**: Switch to **China Mirror** in the setup wizard, check **Installation log** for proxy issues, or set `DSH_SKILLNET_PYTHON` to an existing Python environment.
- **Discover timeouts or GitHub rate limits**: Click **Refresh**, try keyword search, or configure a GitHub token / mirror under **Settings → Advanced settings**.
- **Can I use automatic routing before building a graph?** Yes. When a graph is unavailable, automatic routing uses the current skill descriptions in the library. You can also pick skills manually from the chat composer.

---

### Development & License

DSH services and tools register in `src/index.js`. The `src/workspace.js` entry point wires together library connections, settings, jobs and routing from `src/workspace/`. SDK requests enter through `python/worker.py`.

The React panel starts in `client/entry.tsx`. Chat tool cards and the quick skill picker live in `client/chat/`, panel styles in `client/styles/`, and the adapted upstream workbench in `client/upstream/`. After editing the client, build and commit the generated `src/panel.js` so DSH can load the checkout directly.

Run the following commands with Node.js 22.19 or newer and an active Python 3.10+ virtual environment.

```powershell
npm ci
python -m pip install -r requirements.txt
npm run typecheck
npm run build
npm run check
npm test
python -m unittest discover -s test -p "*_test.py"
```

- Upstream project: [zjunlp/SkillNet](https://github.com/zjunlp/SkillNet). Synced workbench revision: [UPSTREAM.json](https://github.com/zjunlp/SkillNet-dsh/blob/main/client/upstream/UPSTREAM.json).
- Licensed under the [MIT License](https://github.com/zjunlp/SkillNet-dsh/blob/main/LICENSE). See [NOTICE](https://github.com/zjunlp/SkillNet-dsh/blob/main/NOTICE) for third-party notices.

<div align="center">
  <br>
  <a href="#top">↑ 返回顶部 / Back to Top</a>
</div>
