var a = 'Héllo, “World” — 你好，世界！ don’t'.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}]+/gu, ' ');
var b = Array.from('你好世界');
print(a, b.length, /\p{Script=Han}/u.test('夢'));
