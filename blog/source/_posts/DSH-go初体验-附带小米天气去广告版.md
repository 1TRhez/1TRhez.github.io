---
title: "DSH-go初体验（附带小米天气去广告版））"
date: "2026-12-27 12:53:53"
tags:
  - "软件"
  - "AI"
  - "测评"
categories: []
description: ""
series: ""
---

&emsp;&emsp;第一次听说到[dsh-go](<https://github.com/ccch1mneyyy/dsh-go>)是仓库被封的消息里看到的，一了解才发现原来之前一直不知道手机上有那么强大的agent，以前都以为操作手机是比较敏感的操作，手机agent应该需要root什么的权限吧，最后发现这个[dsh-go](<https://github.com/ccch1mneyyy/dsh-go>)可以通过手机原生无线adb调试做到很多强大的功能，很有意思。

&emsp;&emsp;到手先处理了一个燃眉之急，我手机只剩下1.2GB储存空间了，给dsh-go解锁了完整权限后扫一遍，居然直接清理出来了三十多GB的内容，以前自己清理无用大文件还要翻好久，但它可以通过adb翻出来很久以前下游戏的升级残留，确实挺不错!
![](<https://trhez-studio.pages.dev/media/e54d5b48-fd67-487f-85d5-ae6f967f3a37.webp>)
![](<https://trhez-studio.pages.dev/media/d5503a79-3667-4834-bb21-f00ccd2cb385.webp>)

&emsp;&emsp;随后探索了下软件，设置里有很多深度化的选择，还有自己的插件市场，不仅如此，在手机端运行的dsh-go竟然还支持一部分的桌面端deepseek harness的插件，看到了个去任意应用广告的插件，安装了试试能力。就拿小米自带的天气app广告为例，原生广告非常臃肿。于是给dsh-go派发了下任务!
![](<https://trhez-studio.pages.dev/media/4270c440-b00d-426d-9602-fb4f99c8e6a8.webp>)
![](<https://trhez-studio.pages.dev/media/c8ad2728-1e1a-4316-aa37-ac169d37e7ae.webp>)
&emsp;&emsp;产出很迅速，不用root和模块也可以做到去原生应用的广告，走的是重新封装apk的道路，不过有个小插曲，第一次手动安装被原生安装器拦截了，报错-22，因为再封装给自带签名干没了，安装器不认。
再次让dsh-go自己adb走usb安装，很快给我安上去了，所以如果需要安装使用也要用非自带安装器。

&emsp;&emsp;验收了一下，几处放广告的地方都没广告了，清爽了很多!
![](<https://trhez-studio.pages.dev/media/93da84cd-5c3b-4fa3-ada4-bbebb763db3e.webp>)
![](<https://trhez-studio.pages.dev/media/8e258727-8b1e-4bcd-941e-f1e8b19991c0.webp>)

&emsp;&emsp;顺带一提，dsh-go还帮我把墨笺网页版打包成了手机apk，以后我发博客真像发微博那样了AwA（这一篇其实就是在手机上写的）
![](<https://trhez-studio.pages.dev/media/5c824dc7-ed82-42b9-9603-d34f08323b55.webp>)

&emsp;&emsp;**总而言之**，这个项目确实对得起他快百k的star，至少我现在用下依旧很满分，ui舒适，操作简单，社区强大，可玩性高，适配做的也很好，值得一试。

&emsp;&emsp;最后，下载地址[dsh-go官方仓库](<https://github.com/ccch1mneyyy/dsh-go>)，可以给原作者也点个star支持一下。

&emsp;&emsp;小米天气去广告[安装包v17.0.3.28](<https://github.com/1TRhez/1TRhez.github.io/releases/download/weather-adfree-17.0.3.28/MIUIWeather-17.0.3.28-adfree.apk>)（仅供技术交流学习）
