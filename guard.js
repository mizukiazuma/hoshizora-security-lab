// 会員ページの見張り番
// ログインしていなければ、ログイン画面（index.html）へ戻します。
// ※ ブラウザ側のチェックなので、本物のサイトではサーバー側でも必ず確認します。
if (!sessionStorage.getItem('member')) {
  location.replace('index.html');
}
