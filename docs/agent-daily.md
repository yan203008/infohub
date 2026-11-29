# InfoHub 日报维护

- 只采集并发布公开的 AI 内容；不读取或发布私人收藏、笔记、环境变量或任何凭据。
- 原来源：Follow Builders 公开 X 快照，技术动态 X 公开滚动榜，Hugging Face Daily Papers 对应日期榜、GitHub Trending。历史榜单仅用可核验的带日期快照（例如 GitStock，区分 UTC 快照日期与北京时间），不拿今天的排名补昨天。
- 北京时间每天使用 `content/daily/YYYY-MM-DD.json`。参考已有数据；输入为 date、checkedAt（ISO 时间）、mode（daily/backfill）、sources、items，可选 overviews。每个条目包含 sourceKey、title、summary、sourceLabel、sourceUrl（HTTPS）、publishedAt、tags、paragraphs；可选 facts、externalLinks。日期按北京自然日分组，原帖/论文发表日期保留，榜单使用明确的观测时间。
- 来源键为 follow-builders、technical-x、papers、github。状态为 ok、empty（成功且无条目）、partial（有覆盖缺口）、unavailable（未取到），均附 note。允许某个源失败时发布其他来源；全部失败时不填假数据，不覆盖历史。快照中仍已知的条目以原文链接去重。
- 每日精选按中文整理，不复制长文，不把标题或预览不足的内容当作完整结论。历史只有短摘时注明是节选。限制每栏目数量，保留出处。
- `npm run test:daily` 验证结构及合并。main 上日报路径变更触发 GitHub Pages 部署；同一发布流程也可手动运行。检查站点 `generated-feed.json`、`daily-status.json` 和用户首页；GitHub Actions 成功不等同内容已可访问。
