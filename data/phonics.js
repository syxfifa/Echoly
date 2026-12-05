'use strict';

// Each row maps the spelling of one word to US English sounds.
// The | separator marks a syllable boundary. An empty sound marks silent spelling.
(() => {
  const rows = `
50:fɪfti
a:ə
a:ə|cr:kɹ o:ɔ ss:s
a:ə|g:ɡ ai:ɛ n:n
all:ɔl
a:æ n:n d:d
a:ɛ n:n|y:i
a:æ pp:p|le:əl s:z
are:ɑɹ
a:ə|r:ɹ ou:aʊ n:n d:d
a:æ t:t
au:æ n:n t:t
au:ɔ|t:t u:ə mn:m
a:ə|w:w ay:eɪ
b:b a:æ m:m|b:b oo:u
b:b a:æ s:s|k:k e:ə t:t|b:b all:ɔl
b:b e:i
b:b ea:i ch:tʃ
b:b e:ɪ|c:k au:ʌ s:z e:
b:b e:ɛ l:l t:t
b:b e:ɛ st:st
b:b i:ɪ g:ɡ
b:b i:aɪ k:k e:
b:b ir:ɝ d:d
b:b ir:ɝ th:θ|d:d ay:eɪ
bl:bl ow:oʊ s:z
b:b u:ʌ s:s
b:b y:aɪ
c:k a:æ n:n
c:k ar:ɑɹ
c:k are:ɛɹ|f:f u:ə l:l
c:k a:æ t:t
c:s e:ɛ n:n|tre:tɚ
ch:tʃ i:ɪ ck:k|e:ə n:n s:z
ch:tʃ i:aɪ|n:n a:ə
ch:tʃ ore:ɔɹ
c:s i:ɪ|n:n e:ə|m:m a:ə
c:s i:ɪ|t:t y:i
cl:kl ea:i n:n
cl:kl o:oʊ th:ð e: s:z
cl:kl ou:aʊ d:d s:z
cl:kl ou:aʊ d:d|y:i
c:k oa:oʊ t:t
c:k o:oʊ l:l d:d
c:k o:ʌ m:m e:
c:k o:ʌ m:m e: s:z
c:k ow:aʊ
cr:kɹ ea:i m:m
cr:kɹ o:ɔ ss:s
c:k u:ʌ t:t
d:d a:æ n:n ce:s
d:d ay:eɪ
d:d e:ɛ sk:sk
d:d i:ɪ ff:f|er:ɚ|e:ə n:n t:t
d:d i:ɪ sh:ʃ|e:ɪ s:z
d:d o:u
d:d o:ɔ g:ɡ
d:d o:oʊ n:n ': t:t
d:d o:ʌ n:n e:
d:d ow:aʊ n:n
dr:dɹ i:aɪ|v:v er:ɚ
ea:i s:z|y:i
e:ɛ gg:ɡ s:z
e:ɪ n:n|j:dʒ oy:ɔɪ
e:i|qu:kw a:eɪ|t:t or:ɚ
e:ɛ v:v|er:ɚ|y:i
f:f ar:ɑɹ
f:f a:æ m:m|i:ə|l:l y:i
f:f ar:ɑɹ m:m
f:f a:æ st:st
f:f ee:i d:d
f:f ee:i l:l s:z
f:f i:aɪ n:n d:d
f:f i:aɪ v:v e:
fl:fl oor:ɔɹ
fl:fl ow:aʊ|er:ɚ s:z
fl:fl y:aɪ
f:f oo:ʊ t:t
f:f oo:ʊ t:t|b:b all:ɔl
f:f or:ɔɹ
fr:fɹ ie:ɛ n:n d:d
fr:fɹ ie:ɛ n:n d:d s:z
fr:fɹ o:ʌ m:m
f:f u:ʌ n:n
g:ɡ e:ɛ t:t
g:ɡ ir:ɝ l:l
g:ɡ i:ɪ v:v e:
g:ɡ o:oʊ
g:ɡ oe:oʊ s:z
g:ɡ o:oʊ|i:ɪ ng:ŋ
g:ɡ oo:ʊ d:d
gr:ɡɹ a:æ ss:s
gr:ɡɹ ee:i n:n
gr:ɡɹ ow:oʊ s:z
h:h a:æ n:n d:d s:z
h:h ar:ɑɹ d:d
h:h a:æ v:v e:
h:h e:ɛ l:l|m:m e:ə t:t
h:h e:ɛ l:l p:p
h:h e:ɛ l:l p:p|f:f u:ə l:l
h:h ere:ɪɹ
h:h ere:ɪɹ 's:z
h:h igh:aɪ
h:h o:oʊ m:m e:
h:h o:ɑ sp:sp|i:ɪ|t:t a:ə l:l
h:h ow:aʊ
i:aɪ
i:aɪ ce:s
i:aɪ|d:d e:i|a:ə
i:ɪ ll:l
i:ɪ n:n
i:ɪ t:t
i:ɪ t:t ': s:s
j:dʒ o:ɑ b:b
j:dʒ oi:ɔɪ n:n
j:dʒ u:ʌ m:m p:p
k:k ee:i p:p
k:k i:aɪ n:n d:d
k:k i:aɪ t:t e: s:s
kn:n ow:oʊ
l:l e:ɛ f:f t:t
l:l e:ɛ t:t ': s:s
l:l i:aɪ|br:bɹ ar:ɛɹ|y:i
l:l igh:aɪ t:t
l:l i:aɪ k:k e:
l:l o:ɔ ng:ŋ
l:l o:ɑ t:t
m:m ee:i t:t
m:m i:ɪ l:l k:k
m:m i:ɪ n:n|u:ɪ t:t e: s:s
m:m o:ʌ n:n|ey:i
m:m o:ʌ n:n th:θ
m:m u:ʌ m:m
m:m u:ʌ m:m 's:z
m:m u:ju|s:z e:i|u:ə m:m
m:m u:ʌ st:st
m:m y:aɪ
n:n ear:ɪɹ
n:n e:ɛ v:v|er:ɚ
o:ʌ f:v
o:ɑ n:n
or:ɔɹ
or:ɔɹ|a:ɪ n:n g:dʒ|e:ɪ s:z
ou:aʊ r:ɹ
ou:aʊ t:t
ou:aʊ t:t|s:s i:aɪ d:d e:
ow:oʊ n:n
p:p ar:ɑɹ k:k
p:p ear:ɛɹ s:z
p:p i:ɪ ck:k
p:p i:ɪ c:k|n:n i:ɪ c:k
p:p i:ɪ ng:ŋ
pl:pl a:eɪ c:s|e:ɪ s:z
pl:pl a:eɪ n:n e:
pl:pl ay:eɪ
pl:pl ay:eɪ|i:ɪ ng:ŋ
p:p o:ɔ ng:ŋ
qu:kw i:aɪ t:t e:
r:ɹ ai:eɪ n:n
r:ɹ ai:eɪ n:n|y:i
r:ɹ ea:ɛ d:d|y:i
r:ɹ ea:i l:l
r:ɹ e:ɪ|p:p or:ɔɹ t:t
r:ɹ igh:aɪ t:t
r:ɹ oa:oʊ d:d
r:ɹ oo:u m:m
r:ɹ ou:aʊ n:n d:d
r:ɹ u:ʌ bb:b|i:ɪ sh:ʃ
r:ɹ u:ʌ n:n
sch:sk oo:u l:l
s:s ea:i
s:s ea:i|s:z o:ə n:n s:z
s:s ea:i t:t
sh:ʃ are:ɛɹ
sh:ʃ e:i 's:z
sh:ʃ i:ɪ p:p
sk:sk y:aɪ
sn:sn ow:oʊ
sn:sn ow:oʊ|st:st or:ɔɹ m:m
sn:sn ow:oʊ|y:i
s:s o:ʌ m:m e:
s:s o:ʌ m:m e:|t:t i:aɪ m:m e: s:z
sp:sp or:ɔɹ t:t s:s
spr:spɹ i:ɪ ng:ŋ
st:st ar:ɑɹ
st:st ay:eɪ
st:st e:ɛ p:p
st:st e:ɛ p:p s:s
st:st o:ɑ p:p
str:stɹ aigh:eɪ t:t
s:s u:ʌ b:b|w:w ay:eɪ
s:s u:ʌ mm:m|er:ɚ
s:s u:ʌ n:n
s:s u:ʌ nn:n|y:i
s:s u:u|p:p er:ɚ|m:m ar:ɑɹ k:k|e:ɪ t:t
s:ʃ ure:ʊɹ
sw:sw ee:i p:p
sw:sw i:ɪ m:m
t:t a:eɪ k:k e:
t:t al:ɔ k:k
t:t a:eɪ st:st e:
t:t ea:i ch:tʃ|er:ɚ
th:ð e:ə
th:ð ere:ɛɹ
t:t i:aɪ d:d|y:i
t:t i:aɪ m:m e:
t:t ire:aɪɚ d:d
t:t o:u
t:t ow:aʊ n:n
tr:tɹ ai:eɪ n:n
tr:tɹ a:æ m:m
tr:tɹ a:æ v:v|e:ə l:l
tr:tɹ ee:i
tr:tɹ u:ʌ ck:k
tr:tɹ y:aɪ
t:t ur:ɝ n:n
t:ti|v:vi
u:ʌ m:m|br:bɹ e:ɛ ll:l|a:ə
u:ʌ n:n|d:d er:ɚ|gr:ɡɹ ou:aʊ n:n d:d
u:ʌ p:p
u:ʌ s:s
v:v e:ɛ g:dʒ|e:ə|t:t a:ə bl:bəl e: s:z
v:v o:ɑ ll:l|ey:i|b:b all:ɔl
w:w ai:eɪ t:t
w:w al:ɔ k:k
w:w all:ɔl
w:w ar:ɔɹ m:m
w:w a:ɑ sh:ʃ
w:w a:ɑ tch:tʃ
w:w a:ɔ|t:t er:ɚ
w:w ay:eɪ
w:w e:i
w:w ear:ɛɹ
w:w e:ɛ ll:l
w:w i:ɪ n:n d:d
w:w i:ɪ n:n d:d|y:i
w:w i:ɪ n:n|t:t er:ɚ
w:w i:ɪ sh:ʃ
w:w i:ɪ th:θ
w:w o:ʊ m:m|a:ə n:n
w:w o:ʌ n:n|d:d er:ɚ|f:f u:ə l:l
w:w or:ɝ k:k
w:w orr:ɝ|y:i
y:j ar:ɑɹ d:d
y:j ear:ɪɹ
y:j ou:u
y:j our:ɔɹ
z:z oo:u
`;
  const words = new Map(rows.trim().split('\n').map((row) => {
    const syllables = row.split('|').map((syllable) => syllable.trim().split(/ +/).map((part) => part.split(':')));
    return [syllables.flat().map(([text]) => text).join(''), syllables];
  }));

  function parts(english, mode) {
    return [...english.matchAll(/[a-z]+(?:'[a-z]+)?|[0-9]+|[^a-z0-9]+/gi)].map(([word]) => {
      let offset = 0;
      const syllables = words.get(word.toLowerCase());
      if (!syllables) return [{ text: word, sound: '' }];
      return syllables.flatMap((syllable) => {
        const groups = mode === 'phonics' ? syllable : [[
          syllable.map(([text]) => text).join(''), syllable.map(([, sound]) => sound).join(''),
        ]];
        return groups.map(([text, sound]) => {
          const part = { text: word.slice(offset, offset + text.length), sound };
          offset += text.length;
          return part;
        });
      });
    });
  }

  const clip = (sound) => 'sound-' + [...sound].map((char) => char.codePointAt(0).toString(16)).join('-') + '.mp3';
  const sequence = (id, mode) => `break-${mode}-${id}.mp3`;
  const isLongPhrase = (english) => english.trim().split(/\s+/).length >= 3;
  globalThis.EcholyPhonics = {
    parts, clip, sequence, isLongPhrase, interval: 1.2, splitRate: .55, wholeRate: .9,
    pointClip: (sound) => 'point-' + clip(sound),
  };
})();
