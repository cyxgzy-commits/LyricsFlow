# LyricFlow

## 快速启动

推荐 Node.js 24。进入项目根目录，运行 `npm ci`，然后运行 `npm start`，打开 [本机页面](http://localhost:3000)。运行 `npm test` 可检查业务逻辑、云端接口和浏览器模块。没有配置令牌时也能使用内置示例、本地文件导入和离线练习。

## 从 GitHub 部署到 Vercel

1. 在 Vercel 导入 [LyricsFlow 仓库](https://github.com/cyxgzy-commits/LyricsFlow)，生产分支选 `main`，项目根目录使用仓库根目录，框架选 **Other**。保留自动安装和构建设置，Node.js 选 24.x。
2. 在项目的 Environment Variables 中按需添加下表中的值。生产环境和预览环境分别配置。只填写服务端变量，禁止写入公开网页。可参照 [.env.example](.env.example)。本机使用根目录的 `.env`，修改后重启。
3. 部署后访问站点的 `/api/features`，检查已设置令牌的功能是否为 `true`。再试一次语法解析，确认部署环境能连上 InSea。若该服务要求公司内网，需要另行配置受控网络访问。修改平台环境变量后重新部署。

| 变量 | 功能 |
| --- | --- |
| `INSEA_API_TOKEN` | 31856 词卡追问 |
| `INSEA_LYRICS_TOKEN` | 31857 歌词检索 |
| `INSEA_TRANSLATION_TOKEN` | 31858 日译中与词卡 |
| `INSEA_QUIZ_TOKEN` | 31860 随堂练习 |
| `INSEA_GRAMMAR_TOKEN` | 31861 日语逐句解析 |

静态目录为 `public`，同源接口入口为 `api/[action].js`。[Vercel 配置](vercel.json)包含 Kuromoji 词典和函数超时设置。无需在云端启动常驻服务器。详见 [Node.js Functions](https://vercel.com/docs/functions/runtimes/node-js) 和 [Functions 配置](https://vercel.com/docs/project-configuration/vercel-json#functions)。

## Supabase 私人曲库

1. 在 Supabase 创建项目，在 SQL Editor 执行 [supabase/lyricsflow.sql](supabase/lyricsflow.sql)。它会创建权限表、按账号隔离的学习记录、同步函数和私有音频桶。
2. 前往 Authentication → Users → Add user → Create new user，输入自己的邮箱和新密码，选择 Auto Confirm User。只为自己控制的邮箱勾选这个选项。建议在 Authentication 中关闭公开注册。
3. 在 SQL Editor 单独执行下列语句，将示例邮箱换成上一步使用的邮箱。不要把实际邮箱写进仓库。

```sql
insert into lyricflow_private.members(email)
values (lower(trim('you@example.com')))
on conflict do nothing;
```

4. 在 Vercel 项目的 Production 环境设置 `SUPABASE_URL` 和 `SUPABASE_PUBLISHABLE_KEY`，重新部署。前者为项目 HTTPS 地址，后者以 `sb_publishable_` 开头。无需 service role、数据库密码或 Supabase secret key。浏览器仅接收项目地址和发布密钥。五项 InSea 密钥留在服务端，线上调用前会再向 Supabase 确认当前用户在名单内。
5. 登录同一个正式域名，导入有权使用的音频和歌词。在歌曲列表确认云端同步状态，再用手机登录同一账号验证。可在学习偏好中退出登录。退出登录后设备仍保留账号隔离的缓存，建议在个人设备使用。

私有桶 `lyricflow-audio` 按用户 ID 和文件摘要存储，每个文件最大 50 MB。数据库里的 `lyricflow_records` 保存歌曲信息、歌词、对齐时间、语法解析、随堂题目、词卡、追问、分组、学习进度和错题等。删除歌曲会同步删除曲库记录，保留词卡、追问和音频对象。首次在新设备同步时会下载曲库音频，请注意移动数据用量。桌面曲库和其他站点的旧缓存不会自动上传。

本机仍可使用 Windows 便携转换包、本机目录、SQLite 曲库同步和离线语音引擎。线上可从设备导入音频和 LRC，无需这些本机依赖。首次配置后可以手动运行 `node --env-file=.env scripts/check-insea.mjs`，它会分别向五个工作流发送测试材料并使用相应额度。常规构建和单元测试不运行这项联网检查。

## InSea 日语语法解析

首次打开日语歌曲的「语法解析」时，网页通过 `POST /api/grammar` 将原文按行发送给已发布的 `31861/run`，只提交 `lyrics`。纯英文行、间奏、音频、学习记录及词卡不进入本次请求。长歌每批处理最多 8 句，边界附上相邻原文帮助理解跨行句。工作流的 `data.outputs.analysis` 按原句编号和原文核对，展示句意和逐点标注的 N5 至 N1 参考难度。

已解析的部分保存在当前浏览器的 IndexedDB 中，切换标签或刷新后可复用。可暂停、继续、重试缺失部分或重新解析。改动原文或删除歌曲会清除对应缓存，只调整时间轴不会清除。未配置服务或出错时仍可查阅原有解析。

本机课程支持逐句朗读、点击译文选择短语以及单词卡追问。没有音频和时间轴时显示句子编号，已有 LRC 时显示时间。点「添加音频」可以为当前课选取文件，窄屏下入口在歌名旁的「…」。未提供时间轴时，自动估算的位置只供参考。

## 夜间学习

山吹黄标出播放进度，浅葱色标出学习操作。日文歌词使用本地 [Shippori Mincho](https://github.com/google/fonts/tree/main/ofl/shipporimincho) 字体，许可文件在 `public/assets/ShipporiMincho-OFL.txt`。夜景封面使用 `public/assets/midnight.svg`，歌名和歌手随歌曲更新。

歌词默认按句切换，句内的金色进度按读音长度估算。点时间戳可以回到句首。遇到拖音或跨句的尾音，可在「歌词对齐」中逐字标记。逐字对齐时，使用下拉框或前后句按钮选句，试听会跳到所选句的起点，并保持原来的播放或暂停状态。

个人课程数据仅在 localhost 或 127.0.0.1 从 public/local/lesson.txt 读入一次，写入当前浏览器。此目录已排除在 Git、Docker 和分发包之外。部署时请使用分发包或 Dockerfile。旧版封面保存在 public/assets/night.png，通过内置 ImageGen 生成，提示词如下。

Generate one square, full-bleed original Japanese indie nighttime pop single illustration for the cover of a private listening lesson. No text, no symbols, no logos. A lyrical, graphic cel-animation painting with crisp fine ink edges, dramatic darks, limited intense palette of luminous electric ultramarine and deep midnight navy, vivid coral pink and soft luminous cyan. Dynamic side profile portrait, shoulders up: one original young adult woman running toward the right along an elevated urban walkway, her head in the right-center, dark long hair streaming dramatically horizontally to the left in the wind with electric pink and cyan strands, white flowing shirt with deep indigo shadows, slim white wired earbuds, face lit warmly by pink city windows, determined, open-eyed looking forward. Foreground dark horizontal railing at very bottom. Behind her: a beautiful Tokyo night city of luminous high rises in the distance with streaks of passing lights, deep rich cobalt starry sky over three bright salmon pink streaks of cloud, one slender glowing crescent moon near the upper right. The feeling of night air rushing past, wistful, energetic, atmospheric and cinematic. Clean bold silhouette and clear focal point for a small thumbnail. Hand drawn modern Japanese anime illustration with subtle printed texture and striking composition. Square 1:1. No lettering even on buildings. No borders.

建议用 Node.js 22.13 或以上版本，以使用内置 SQLite 本机同步。若 Node.js 20 等环境无法打开数据库，会退回单浏览器模式。当前工作区已经安装分词词典，可以直接运行 `node server.js`。Windows 也可双击 `Start-LyricFlow.cmd`，保持窗口打开，然后访问 [本地页面](http://localhost:3000)。

## 版本和本机曲库迁移

页面底部显示软件版本、运行环境和 Git 提交短码。桌面版检测到未提交文件时会额外标注，预览部署和生产部署分别标为「预览」和「线上」。

从使用过的本机浏览器打开「学习偏好 → 曲库迁移」，导出自己的 `.lfbackup` 文件。在网页版登录目标账号，进入同一页面，选择备份并核对清单，再点「导入当前账号」。备份包含本机曲库、音频文件夹里的 MP3 和当前浏览器缓存的解析及练习，文件未加密，请妥善保管。云端会先回读校验音频，再补充缺少的记录，保留现有版本和删除记录。单个音频上限为 50 MB。

## 导入 YouTube 音频（可选）

网页版和桌面版共用链接导入向导，仅用于自己的录制或有权下载、转换的公开音频。网页版调用独立的 `api/youtube.py`，使用登录账号校验学习权限，按请求在临时目录转换并流式返回 MP3。依赖由 Vercel 按 `requirements.txt` 安装，无需在手机或电脑安装 Python。单个视频限 60 分钟，输入上限 100 MB，输出上限 50 MB。需要登录、直播或受限的视频不支持转换。也可以选择「从本地文件导入」。

云端转换测试可在隔离环境中安装 `requirements.txt` 及 `httpx` 后运行 `python -m unittest discover -s test -p test_hosted_audio.py`。测试使用静音，不访问视频服务。

只用于本人创作、公共领域或明确获准下载和转换的音频。在 Windows x64 上，将原版 `YouTube-MP3-Portable.zip` 放在 `server.js` 旁，照常启动 LyricFlow。无需手动解压、运行 `Start.cmd`、安装 Python 或另开服务。请只使用可信来源的便携包，当前适配器会核对这一版的 SHA-256，再调用包内工具。

启用后，点「导入歌曲」，粘贴单个视频链接并点「下一步」。MP3 就绪后可核对歌名、歌手和学习语言。缺少语言信息时会根据歌名和歌手推测，可以手动修正。点「生成歌词」，可选填专辑、年份、现场版等提示来区分同名歌曲。收到带时间轴的 LRC 后才能点「导入歌曲」。如未配置歌词服务或生成失败，可以选择本地 LRC。

首屏的「从本地文件导入」保留原来的文件导入流程。「编辑歌曲」和「添加音频」也可选择「YouTube 链接」并另存 MP3。不支持登录、直播或批量下载。单个视频限 60 分钟，音轨限 100 MB，超时或失败可以重试或选择本地文件。

网页通过 `/api/features` 检测能力，只向同源的 `POST /api/youtube` 提交单个视频的标准链接。当前适配器只允许回环地址访问。每次导入临时解出包内 Python、yt-dlp、FFmpeg 和转换脚本，复用当前 Node，转换结束或取消后清理临时目录。MP3 走与本地上传相同的存储和同步流程。

Git、分发包和 Docker 镜像不携带便携包。没有转换能力时仍支持本地文件和纯歌词。后续托管可替换转换适配器或同源接口，保留现有前端。接口成功时返回 `audio/mpeg` 和 `X-LyricFlow-Track`（对包含 `title` 和 `artist` 的 JSON 做 URI 编码），失败时返回带 `error` 的 JSON。

## 本机音频和时间轴

自有音频可以放在项目根目录的 `音频` 文件夹。支持 MP3、M4A、AAC、FLAC、WAV 和 OGG，实际可播放格式取决于浏览器。在「导入歌曲」的「本地音频」中选择文件，再用「读取 LRC / TXT」载入时间轴，也可以自动获取或粘贴歌词。已有课程可以继续匹配同名的本地音频和 UTF-8 时间轴，例如 `音频/曲名.mp3` 和 `LRC/曲名.lrc`。

已有课程的歌名和文件名一致、每句原文都能匹配时，本机会为尚未精确校时的课程关联音频和 LRC。已有手动对齐记录时优先使用本机保存的时间轴，其他已关联的文件在刷新时检查更新。修改时间轴前可以先在歌曲选项里导出备份。仅有时间戳的空行表示暂停高亮，适合标记间奏和尾奏。自动估算的时间轴需要自行校准。

点词会在原位置弹出释义、读音与收藏按钮。点「详解与追问」可以查看例句、变形、读法与语气提示，还可以沿用这张词卡的问答记录继续提问。词卡加载时会显示戴耳机的小猫与声波，系统开启减少动态效果时静态显示。

## 日语朗读与追问

当前电脑已在项目目录 `.voice` 安装 [pyopenjtalk-plus](https://pypi.org/project/pyopenjtalk-plus/)，仅本机启动语音进程。换电脑后如需同样的离线朗读，可先安装 Python，在项目目录执行以下命令，再启动 Node 服务。若需要指定 Python，在启动服务前将 `LYRIC_PYTHON` 设为这个解释器的完整路径。

```sh
python -m pip install --target .voice -r requirements-voice.txt
```

本地发音使用 HTS Voice “Mei”，由 MMDAgent Project Team 发布，© 2009–2013 Nagoya Institute of Technology, Department of Computer Science，[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。合成输出做了语速、音量和首尾静音调整。详情见语音包内的 LICENSE_mei_normal.htsvoice。分发包和 Docker 镜像均不含个人课程、音频、时间轴或本机语音包。没有本机语音服务时，网页尝试使用浏览器的对应语音。

「继续追问」使用本机 `.env` 的 `INSEA_API_TOKEN`。Demo 将令牌作为一行纯文本 `INSEA_API_TOKEN=你的令牌` 放在项目根目录，修改后重启。不要放进 `public`。这个文件不进 Git、镜像或分发包。默认仅在本机模式读取本地文件。需要在其他环境启用时，单独配置同名环境变量。不要把包含令牌的整个工作目录分享出去。

[Follow-up 流程](https://ai.insea.io/chatflows/31856) 的运行接口为 `POST https://ai.insea.io/api/chatflows/31856/run?stream=false`。本机 Node 进程加上 Bearer 认证，`query` 是当前问题，`context` 是当前词卡、所在句及这张词卡的相关历史问答组成的字符串。从 `data.outputs.answer` 读取回答。每轮独立发送所需的上下文，无需依靠远端会话保持状态。只有主动提问时才发送，不会附上整首音频。若超出大小限制，请求会报错，不会静默删掉前几轮。

问答按学习语言和词卡上显示的词语保存。相同词语在不同歌曲中可接续提问。打开词卡时，旧版按歌曲保存的问答会按词语归入相应词卡，保留原有记录。宽屏下左侧为词卡，右侧问答可独立滚动。窄屏下问答在词卡下方，整张卡一起滚动。点击问题展开或收起回答。点回答下方的「继续追问」可单独接续这条对话，只附带这条问答及其上文。取消引用后可用这张词卡的历史继续提问。未配置 InSea 时仍可用本地讲解和下方可选的语言服务。

手机端网页关闭下拉刷新。双语歌词按可用高度分组，上下滑动或使用底部箭头翻页。关闭词卡后保留歌词中的选中词，点另一词切换，点时间或行内空白取消。

## 歌曲列表和分组

在顶部进入「歌曲列表」，可以按歌名或歌手搜索，也可以选择「我喜欢的」和「未分组」。勾选歌曲后点「加入分组」，选择已有分组或新建。全选只作用于当前筛选结果。同一首歌可以加入多个分组。移出或删除分组不会删除歌曲。

点歌曲右侧的垃圾桶，或勾选多首后点「删除歌曲」，核对曲名再确认。删除会同步到本机曲库的其他浏览器。内置示例保留。原始文件、已收藏单词、错题和追问记录都会保留。打开「生词本 → 看过的词卡」可查看未收藏的词卡，也可以按歌名搜索。旧版只缓存了部分查词结果，无法确定出处的词卡不显示歌名。

在头像的「学习偏好」里设置假名、中文翻译、自动跟随和歌词字号。词卡只显示独立例句，追问仍使用所在句的上下文。

## 本机存储和浏览器同步

在同一台电脑的 Chrome 和 Codex 预览中打开 [本地页面](http://localhost:3000)，歌曲列表显示「本机自动同步」时使用同一个本机曲库。首次连接会合并不同浏览器的已有课程。导入的歌曲、音频、译文、时间轴、分组、收藏、生词、错题、词卡、追问、学习偏好及歌曲进度会自动同步。各窗口可独立选择和播放歌曲，音量互不影响。暂停的播放器会跟随保存的进度。

保持本机服务运行。页面通常每隔几秒检查更新，编辑、答题或打开弹窗时可能延后。看到「等待重新连接」时会自动重试。单个同步音频上限为 256 MB。若同时修改同一首歌而发生冲突，请在曲库查看「本地编辑副本」。

数据保存在项目下的 `本机曲库/LyricFlow.sqlite`。备份前请先等同步完成，关闭本机服务，再复制整个 `本机曲库` 文件夹。原始音频及 LRC 文件可另行备份。本机曲库不包含在分发包或 Docker 镜像里。共用这台电脑的用户都可能访问本机曲库，请勿把本机接口直接代理到公网。

## InSea 日译中与词卡

本地 .env 的 INSEA_TRANSLATION_TOKEN 用于工作流 31858。重启服务后生效。POST /api/workflows/31858/run/dev 接收顶层 japanese_text，读取 data.outputs.translation 及可选的 study_card。令牌不会发给浏览器。

已配置 InSea 日译中时，导入日语歌曲会自动补译。开启中文翻译后，旧课缺少译文时也会自动补译，只发送缺译原句。服务异常可在歌曲选项里选「补全中文翻译」重试。日语歌词显示原文、假名和中文翻译，不显示罗马音。原歌词中的英文句子照常保留。补译时重复句合并发送，使用临时行号核对返回的译文，保留原时间轴。分批返回的句子未能逐句对应时不覆盖原文。点选短语后可单独翻译。翻译不上传音频。

点词先看简短中文释义。配置 InSea 后默认自动补全，缺少释义的速查卡或打开「详解与追问」时会按需发送当前日语词。首次查询先显示已有内容，收到结果后自动展示例句、近反义词、变形、常用短语及助词搭配。具体项目由工作流返回，关系不明确的词显示为「相关词」。结果会缓存并参与本机同步，手动编辑的内容优先。查询失败可重试，也可在右上角「学习偏好」关闭自动补全。

## 导入一首歌

从本地文件导入或编辑歌曲时，输入歌名，按需填写歌手、专辑、现场版等提示。先选音频可以按时长查找。点「自动获取歌词」后，仅把歌名、歌手、提示和已选音频的时长发送给 InSea。需要区分同名歌曲时，在描述里补充版本信息再搜。可在结果里查看来源，下载原文或合并后的双语 LRC 或 TXT。

工作流返回「翻译正文」时，导入页会显示已匹配的中文句数，并将译文用 ` | ` 附在对应原句后面。时间轴以原文为准，遇到缺译或同一时刻有多种译文时留空。没有时间戳的译文只在行数一致时按顺序合并。已有草稿和搜索结果原文逐句一致时，点「仅补中文译文」可保留手动对齐的时间轴和已有中文。仅在缺少中文时才需要另外使用 31858 补译。

带时间轴的结果会填入空白歌词框。已有歌词、版本时长相差超过 3 秒或只有纯文本时，需确认后才填入。末句超出音频长度时请换一个版本。填入只修改草稿，点「开始学习」或「保存修改」才会写入本机课程。先导入歌词、后添加音频时会沿用已保存的 LRC。

搜词使用独立的 `INSEA_LYRICS_TOKEN`，本机可在根目录 `.env` 中配置，重启服务后生效。工作流 31857 使用已发布的端点 `/api/workflows/31857/run`，请求体为顶层 `song_title` 和 `description`。服务端将 `data.outputs.翻译正文` 映射为 `translation`，随歌词、格式、版本提示和来源一起返回。发布前确认已发布的工作流地址并配置环境变量。未设置搜词令牌时仍可粘贴歌词或读取文件。

在「歌曲列表」选择《夜に駆ける》可预填歌名和歌手。选取自己的音频并粘贴歌词，或读取 UTF-8 编码的 LRC、TXT 文件。音频可省略。浏览器播放本地文件，启用本机同步时会将音频副本保存到本机曲库，不发给 InSea。

每行一句。时间戳和竖线后的译文都可以省略。例如

```text
[00:00.00] 夕暮れの空に星がひとつ | 黄昏的天空中，有一颗星星
[00:05.00] いつもの駅で君を待ってる | 我在老地方的车站等你
```

支持多个时间戳、同一时间戳先原文后译文以及 LRC 整体偏移。纯文本按音频时长等分，无音频时每句五秒。点歌名旁边的「…」可编辑歌词、校准每句秒数、导出双语 LRC。

## 歌词对齐

打开有音频的个人歌曲，点播放器下方「歌词对齐」。手机点歌名旁的计时器图标，或在「…」里选「歌词对齐」。试听从原来的播放位置开始，支持拖动进度、调整速度和前后跳 3 秒。上方金色歌词反映当前试听效果，列表蓝绿色框表示选中的歌词。

- 整首偏移适用于每句都偏早或偏晚。歌词出现太晚就点「提前」，反之点「延后」，每次调整 0.1 秒。也可以输入偏移秒数，或选中一句歌，听到这句开头时点「以第几句对齐整首」。
- 逐句对齐适用于个别句子或没有时间轴的歌。选择起始句，点播放，听到每句开头就点标记或按空格。标记后自动选中下一句。可直接输入选中句的起始时间，点每行右侧播放图标从提前一秒处试听。
- 逐字对齐时，选一句再点要调整的字。播放时按空格或点「标记」记录起唱时间并选中下一个字，也可以每次微调 0.01 秒。首字与句首同步，带蓝绿圆点的字有手动标记，其余字在标记间自动分配。点「清除标记」可让选中字恢复自动估算。
- 时间框与试听都显示分、秒和两位小数。可输入 02:35.369 或 155.369，内部保留毫秒精度。整首偏移允许输入负值。
- 句尾拖到下一句时，选中末尾几个字标记起点，再点「结束」设置收音时间。两句会在重叠时同时高亮，下一句的起点保持不变。「试听句尾」会多播放一小段，方便核对。逐字标记不能越过间奏、下一句结束或音频结尾。
- 在人声结束处暂停试听，点「添加间奏」。从这一刻到下一句或曲终，歌词区显示「（间奏）」。每句后可添加一处，可在对齐列表中删除。间奏只记录时间，不参与查词、收藏、朗读、语法解析或练习，也不改变原有歌词的编号和收藏位置。导出 LRC 时会保留间奏。
- 「撤销」回退一步，「还原」回到手动调整之前的时间轴。「取消」放弃本次草稿。「保存对齐」会按歌曲保存时间轴和逐字标记并参与本机同步，原音频与磁盘上的 LRC 保持不变。「导出双语 LRC」只包含逐句时间和间奏，逐字标记保存在应用内。

点单词查词，长按收藏，拖过一段文字可查看短语。点中文译文进入整句翻译面板，在面板内点首尾词重新选区。书签收藏整句。播放区的前后键按句跳转，循环键在顺序、单句、单曲三种模式之间切换。

「单词表」按词性分组，可逐组展开或全部展开，组内按歌词首次出现的顺序排列。日语歌曲保留英文原文，纯英文行不自动补译，英文词不列入日语单词表。动词按活用标注一类（五段）、二类（一段）、三类（サ变和カ变）。缺少可靠分类时保留原词性。

在日语歌词中点按单词可查看释义。拖过多个词，松开后自动显示选段的中文译文，也可在弹窗中编辑选中的日文。优先复用已存的选段翻译，缺少时自动将选中文字发给 InSea。通过「查看词卡」可收藏整个组合词，原歌词的分词和时间轴保持不变。

在「生词本 → 单词」中，可点单词右侧的「删除」，也可选择「批量删除」并勾选多项。「全选」只勾选当前搜索结果。删除后可在底部提示中点「撤销」。删除仅取消收藏，保留看过的词卡、收藏句子和错题，变更随本机曲库同步。

「背单词」可从当前歌曲、其他日语歌曲、全部日语歌曲、生词本或看过的词卡抽题。可单练或混合练习日译中、中译日、平假名、动词变形、动词分类和词性。题目按现有词卡资料生成，题量不足时缩短本轮练习。翻译输入题支持手动将其他正确译法判为答对。

「随堂练习」按歌曲在当前浏览器的 IndexedDB 中保存最近一轮题目、已提交的答案反馈、进度和成绩。切换页面或刷新后，再次进入会接着上次的位置。生成期间切到其他页面，原请求会继续。答完后可点「重练本轮」复用原题，跳过已掌握的考点，或点「挑战新题目」按最新进度出题。新题成功生成后才会替换上一轮。删除歌曲或修改歌词原文会清除这首歌的练习缓存，保留错题和累计掌握记录。

配置服务端环境变量 `INSEA_QUIZ_TOKEN` 后，日语随堂练习首次出题、失败后手动重试及「挑战新题目」会通过同源 `POST /api/quiz` 调用 InSea 工作流 31860。开发时可将令牌放入根目录的 `.env`，修改后重启服务。正式部署时请在服务端配置令牌并为接口设置用户访问控制。浏览器不会收到令牌。

出题材料包括当前歌曲的日语原句、翻译、语法、单词表、本曲相关的收藏词、词卡及近期追问节选，按长度选取。请求同时包含歌曲 ID、掌握条件和跨歌曲的考点答对次数，不发送音频。工作流每轮尝试生成 12 道单选或多选题。多选须选全且没有错选。材料不足、接口失败或等待时间过长时，可使用本地练习。英语课程和未配置接口的版本仍使用本地练习。

「学习偏好」里的「随堂练习掌握条件」默认是累计答对 3 次，可选 1 到 10 次，下一轮生效。工作流考点按 `knowledge_id` 跨歌曲累计，答错不清零，错题重练答对也计入。每次出题都传 `mastery_threshold`、`progress[].correct_count` 及按当时阈值重算的 `mastered_ids`。调高阈值后，未达到新阈值的考点自动恢复，原次数保留。本地练习的旧语法名称和工作流的考点 ID 分开累计，避免把同一助词的不同用法合并。

「背单词」的六种题型由网页用已有词卡在浏览器内生成和判分，无需调用出题工作流。当前本机曲库同步仅适用于同一台电脑。部署后可通过上面的 Supabase 私人曲库同步词卡与学习记录。

「错题本」自动收录背单词、填空、默写和随堂练习中的错题。可筛选歌曲和题型，单独重做或重练筛选出的全部题目。重复答错会更新最近的作答和累计次数，答对或标为已掌握后移出。旧版记录没有累计次数，按一次计入。

## 内容与数据

- 《夏の帰り道》为 12 句原创示范，Sora 是示例署名，N4 是建议难度。演示从第 10 秒开始，后续记忆上次位置。Sound 生成一分钟原创器乐伴奏，日语跟读和点词发音可使用本机或浏览器语音。示范不包含演唱人声。
- 导入或修改日语歌词时，应用的 `POST /api/readings` 调用本机 Node.js 里的 kuromoji 和随包词典，返回分词、假名、词性和原形。打开「单词表」时，前端按首次出现顺序汇总，过滤助词、助动词和符号，按原形或词面去重。基础中文词义来自已有数据和本地词库。打开单词表本身不会触发 InSea 请求。自动读音、词形和语法模式可能误判，尤其是人名、特殊唱法、口语缩略和不规则变化。
- 支持[浏览器内置翻译](https://developer.chrome.com/docs/ai/translator-api)时，可在翻译面板选择「本地翻译」。首次使用可能下载语言包。在翻译面板选择 Google 翻译会在新标签页打开并传递选中的文字。
- 浏览器用 IndexedDB 缓存音频和课程，用 localStorage 缓存学习记录。清除站点数据会丢失尚未同步的内容。「仅此浏览器」模式下，浏览器中保存的是唯一副本。公开部署时禁用本机曲库，通过 Supabase 登录后可在设备间同步。
- 在 `public/course.js` 维护语言和示范课，在 `public/learning.js` 配置分词、语法和出题规则，在 `public/tutor.js` 维护读音提示、分步语法和常见问题。已支持英语导入和基础练习。新增语种时也要扩展 `server.js` 的语言列表及界面中的旗帜样式。

## 服务器

在新环境复制源码和 public 目录，安装 Node.js 和 npm 后执行

```sh
npm ci --omit=dev --ignore-scripts
npm start
```

默认监听 127.0.0.1 和端口 3000。可用环境变量 HOST 和 PORT 调整。也可以构建容器，在服务器本机通过反向代理提供 HTTPS。

```sh
docker build -t lyricflow .
docker run -d --name lyricflow --restart unless-stopped -p 127.0.0.1:3000:3000 lyricflow
```

可选的高级讲解使用兼容 Chat Completions 的 JSON 接口。在进程环境设置 LANGUAGE_API_URL（包含完整路径）、LANGUAGE_MODEL、LANGUAGE_API_KEY 后重启。密钥仅在服务端使用。勾选高级分析后，歌词每五行一批发送给所配置的服务，生成翻译、语法解析和词卡。点「在线翻译」会发送所选文本和所在句。公网启用付费服务前应在反向代理上限制访问和调用频率，应用未内置计费系统。

## 素材

图标使用 Lucide，许可证见 public/assets/lucide-LICENSE.txt。封面由内置 ImageGen 生成，文件为 public/assets/dusk.png。生成提示词如下。

Square, edge-to-edge cover art for an original Japanese indie single. Beautiful cinematic Japanese anime background painting, hand-drawn 2D cel art with delicate ink lines and sophisticated graphic composition. Seen from slightly behind in close profile at a high rooftop railing overlooking a detailed sparkling Tokyo city at blue hour, a single young adult Japanese woman in a loose white short sleeve shirt, dark navy shoulder-length hair flowing dramatically to the left in the wind, wearing big white retro over-ear headphones with visible cable, looking to the right toward the horizon. Her head centered slightly left, her upper body occupies lower left half of square, strong silhouette, wispy strands edged in warm pink light. The sky is breathtaking, vast ultramarine and electric cobalt blue overhead scattering to soft periwinkle, towering luminous coral and peach pink cumulus clouds and golden orange at horizon behind her, tiny evening stars and one fine white diagonal airplane contrail. City below, twinkling colorful lights, a slim illuminated red Tokyo tower in distance at right. A wistful sense of freedom and summer breeze. Rich vivid color separation, elegantly simplified bold shapes with exquisite fine detail, clean professional illustration, printed Japanese city pop album aesthetic. Absolutely NO typography, lettering, watermark, border, mockup or graphic symbols. Full bleed square.
