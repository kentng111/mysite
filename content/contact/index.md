---
title: お問い合わせ
description: 建築設計事務所 snu へのお問い合わせ。設計のご相談・ご依頼はこちらのフォームからどうぞ。
slug: contact
tags:
  - contact
draft: false
color: "#F1F9F2"
year: 9999-00
index: a003
neko: true
---
<form action="https://ssgform.com/s/8GZjIVpyN5AV" method="post">
  <p>
    <label for="name">お名前</label><br>
    <input
      type="text"
      id="name"
      name="name"
      placeholder="山田 太郎"
      required
      style="width:100%; box-sizing:border-box;">
  </p>

  <p>
    <label for="email">メールアドレス</label><br>
    <input
      type="email"
      id="email"
      name="email"
      placeholder="email@example.com"
      required
      style="width:100%; box-sizing:border-box;">
  </p>

  <p>
    <label for="message">お問い合わせ内容</label><br>
    <textarea
      id="message"
      name="message"
      rows="10"
      required
      style="width:100%; box-sizing:border-box;"></textarea>
  </p>

  <p class="form-hp" aria-hidden="true">
    <label for="website">この欄は空のままにしてください</label>
    <input type="text" id="website" name="website" tabindex="-1" autocomplete="off">
  </p>

  <p>
    <button type="submit">送信</button>
  </p>
</form>

