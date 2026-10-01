---
title: -(持续更新)更新日志-
date: 2026-04-18 2:08:14
tags:
    - 科技
    - 网站
---

# — — 更 新 日 志 🛠️ — —

###### 其实是修bug日记 TvT

---

### 更新记录 (Changelog)

<div style="border-left: 2px solid #49b1f5; padding-left: 20px; margin-left: 10px;">

<div style="margin-bottom: 20px; position: relative;">
<strong style="color: #49b1f5;">v1.1.0 | 2026-10-01 晚</strong>
<p>
• <b>工作流接入</b>：正式引入 <code>DeepSeek Harness</code> 参与博客维护，从改配置、压缩图片到发文部署全流程都能托管。说实话，AI 的迭代速度真的有点吓人。<br>
• <b>图片瘦身</b>：<code>5.png</code> 由 PNG 转 JPEG（3.17MB → 142KB），<code>1.jpg</code> 重新编码（270KB → 61KB），图库总体积从 7.87MB 降到 1.53MB —— 足足省了 6.33MB。文件名与路径一个没动，图片依旧正常显示。<br>
• <b>全站搜索上线</b>：接入本地索引搜索，导航栏多了个放大镜，不用账号也不依赖服务器，想找哪篇直接搜。<br>
• <b>公式渲染修复</b>：揪出并修掉了 <code>breaks</code> 造成的行间公式失效问题 —— 之前第一章的梯度下降公式和关于页的积分公式，其实一直在页面上显示成 LaTeX 源码 TvT<br>
• <b>配置解耦</b>：把主题个性化设置抽到根目录的配置文件里，以后升级 Butterfly 主题直接覆盖整个主题文件夹也不会冲掉装修。<br>
• <b>公告更新</b>：侧边栏的“正在备战中考”功成身退，已撤下 🎓<br>
• <b>细节修正</b>：关于页那个没渲染出来的小标题补上了；文章“更新于”的时间也不再暴露文件真实修改时间。
</p>
</div>

<div style="margin-bottom: 20px; position: relative;">
<strong style="color: #49b1f5;">v1.0.3 | 2026-04-19 下午</strong>
<p>
• <b>架构减负</b>：果断移除 <code>GitHub Actions</code> 自动化流，回归最纯粹、可控的本地手动部署模式。<br>
• <b>顶栏添加</b>：添加了顶部的几个导航栏，定位文章与页面更加快速。<br>
• <b>体验优化</b>：清理了昨晚调试留下的冗余配置文件，站点运行更加清爽。
</div>

<div style="margin-bottom: 20px; position: relative;">
<strong style="color: #49b1f5;">v1.0.2 | 2026-04-19 凌晨</strong>
<p>
• <b>资源路径重构</b>：彻底解决 MarkText 自动转义绝对路径导致的“图裂”问题，统一回归 <code>/images/</code> 根目录逻辑。<br>

• <b>渲染机制纠偏</b>：手动将 Markdown 图片语法改为 HTML <code>&lt;img&gt;</code> 标签，强制锁定路径，绕过 Hexo 渲染歧义。<br>

• <b>SSH 端口突围</b>：在 22 端口被封锁的绝境下，通过配置 <code>config</code> 文件强制 SSH 走 <b>443 端口</b>，成功实现加密隧道连接。<br>

• <b>部署权限修复</b>：重置 ED25519 认证密钥并完成 GitHub 身份对等验证，解决 <code>Permission denied</code> 报错。<br>

• <b>自动化部署博弈</b>：在 GitHub Action 秘钥死锁与本地手动部署之间达成平衡，确保源码与静态网页双端同步。<br>

</p>
</div>

<div style="margin-bottom: 20px; position: relative;">
    <strong style="color: #49b1f5;">v1.0.1 | 2026-04-18 下午</strong>
    <p>
      • <b>副标题进化</b>：开启 shuffle 随机模式，让主页副标题文案随缘相遇。<br>
      • <b>标题修缮</b>：解决了 YAML 转义问题，修复了文章排版错乱的问题💢。<br>
      • <b>工具迁移</b>：日志编辑从PyCharm转向 MarkText 编辑器，效率提升。<br>
      • <b>捐赠入口</b>：点击微信图标或者侧边栏可以给我打钱ovo。<br>
      • <b>身份挂载</b>：正式添加“萌ICP备20268838号”。<br>
      • <b>脚本部署</b>：添加了GitHub Action秘钥报错弄得我头痛，不过最后还是成功了。<br>
    </p>

</div>

<div style="margin-bottom: 20px; position: relative;">
    <strong style="color: #49b1f5;">v1.0.0 | 2026-04-18 凌晨</strong>
    <p>
      • <b>站点诞生</b>：Hexo + Butterfly 框架成功部署于 GitHub。<br>
      • <b>域名绑定</b>：从localhost:4000挂到1TRhez.github.io~<br>
      • <b>配置对接</b>：完成 SSH 密钥绑定，实现本地一键推送。<br>
    </p>
  </div>
