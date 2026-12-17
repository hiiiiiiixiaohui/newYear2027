# 在零点之前

一个给她的跨年夜。点夜空放烟花，按住开出一颗心。元旦前一分钟会自己进入倒数。

改名字：编辑 `src/config.js` 里的 `me` 和 `her`，推送到 `main`。GitHub Actions 会自动构建，并发布到 GitHub Pages。

```bash
npm install
npm run dev
```

写信和许愿的接口地址不写在仓库里。在 GitHub 仓库的 Settings → Secrets and variables → Actions → Variables 新增 `API_BASE`，值是 https 的接口来源（不要带路径和末尾斜杠）。推送到 `main` 时，Actions 会在构建前把它写入页面。本地 `npm run dev` 仍默认请求本机 `8080`。
