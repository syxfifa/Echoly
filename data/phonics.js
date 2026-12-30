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
a:eɪ g:dʒ e:
a:æ pp:p|le:əl
b:b a:eɪ|b:b y:i
b:b a:æ ck:k
b:b a:æ g:ɡ
b:b all:ɔl
b:b a:ə|ll:l oo:u n:n
b:b a:æ th:θ|r:ɹ oo:u m:m
b:b eau:ju|t:t i:ə|f:f u:ə l:l
b:b e:ɛ d:d
b:b e:ɛ d:d|r:ɹ oo:u m:m
bl:bl a:æ ck:k
bl:bl ue:u
b:b oo:ʊ k:k
b:b o:ɑ x:ks
br:bɹ o:ʌ|th:ð er:ɚ
b:b u:ʌ t:t
b:b ye:aɪ
c:k a:æ p:p
c:k are:ɛɹ
c:k a:eɪ s:s e:
ch:tʃ air:ɛɹ
ch:tʃ ee:i p:p
ch:tʃ i:aɪ|n:n e:i s:z e:
cl:kl o:oʊ s:z e:
c:k o:ʌ|l:l our:ɚ
c:k o:ʌ|l:l our:ɚ|f:f u:ə l:l
c:k oo:ʊ k:k|i:ɪ ng:ŋ
c:k ou:aʊ n:n t:t
d:d a:æ d:d
d:d a:æ dd:d|y:i
d:d ear:ɪɹ
d:d i:aɪ|n:n i:ɪ ng:ŋ
d:d oor:ɔɹ
e:ɛ gg:ɡ
ei:eɪ gh: t:t
e:ɪ|l:l e:ɛ|v:v e:ə n:n
e:ɪ|r:ɹ a:eɪ|s:s er:ɚ
e:ɛ v:v|er:ɚ|y:i|b:b o:ɑ|d:d y:i
e:ɛ v:v|er:ɚ|y:i|one:wʌn
e:ɛ v:v|er:ɚ|y:i|wh:w ere:ɛɹ
f:f ir:ɝ st:st
f:f ou:aʊ n:n d:d
f:f our:ɔɹ
g:ɡ a:eɪ m:m e:
g:ɡ oo:ʊ d:d|b:b ye:aɪ
gr:ɡɹ a:æ n:n d:|m:m a:ɑ
gr:ɡɹ a:æ n:n d:|p:p a:ɑ
gr:ɡɹ ea:eɪ t:t
g:ɡ ue:ɛ ss:s
h:h a:æ pp:p|y:i
h:h e:i
h:h e:ə|ll:l o:oʊ
h:h i:aɪ
h:h oo:u|r:ɹ ay:eɪ
h:h u:ʌ n:ŋ|gr:ɡɹ y:i
k:k i:ɪ d:d
k:k i:ɪ tch:tʃ|e:ə n:n
kn:n o:ɑ t:t
l:l i:ɪ s:s t:|e:ə n:n
l:l i:ɪ tt:t|le:əl
l:l i:ɪ|v:v i:ɪ ng:ŋ
l:l oo:ʊ k:k
l:l o:ɔ st:st
l:l o:ʌ v:v e:
l:l u:ʌ ck:k|y:i
m:m a:æ|g:dʒ i:ɪ|c:k a:ə l:l
m:m a:eɪ k:k e:
m:m a:ɛ|n:n y:i
m:m e:i
m:m i:i|aow:aʊ
m:m or:ɔɹ|n:n i:ɪ ng:ŋ
m:m s:ɪz
m:m u:ʌ mm:m|y:i
n:n a:eɪ m:m e:
n:n ew:u
n:n i:aɪ c:s e:
n:n i:aɪ n:n e:
n:n o:oʊ
n:n o:ɑ t:t
n:n ow:aʊ
n:n u:ʌ m:m|b:b er:ɚ
o:oʊ h:
o:oʊ|k:keɪ
one:wʌn
o:oʊ n:n|l:l y:i
o:oʊ|p:p e:ə n:n
or:ɔɹ|a:ɪ n:n g:dʒ e:
p:p a:æ ck:k
p:p ai:eɪ n:n t:t
p:p e:ɛ n:n
p:p e:ɛ n:n|c:s i:ə l:l
p:p eo:i|p:p le:əl
ph:f o:oʊ|t:t o:oʊ
p:p i:ɪ c:k|t:tʃ ure:ɚ
p:p i:ɪ n:ŋ k:k
pl:pl ea:i s:z e:
p:p oi:ɔɪ n:n t:t
p:p ur:ɝ|p:p le:əl
p:p u:ʊ t:t
r:ɹ ai:eɪ n:n|b:b ow:oʊ
r:ɹ ea:i d:d
r:ɹ e:ɛ d:d
r:ɹ o:oʊ p:p e:
r:ɹ u:u|l:l er:ɚ
s:s ay:eɪ
sch:sk oo:u l:l|b:b a:æ g:ɡ
s:s ee:i
s:s e:ɛ|v:v e:ə n:n
sh:ʃ e:i
sh:ʃ ow:oʊ
s:s i:ɪ ng:ŋ
s:s i:ɪ s:s|t:t er:ɚ
s:s i:ɪ t:t
s:s i:ɪ x:ks
s:s o:oʊ
s:s o:ɔ ng:ŋ
st:st a:æ n:n d:d
st:st or:ɔɹ|y:i
sw:sw ee:i t:t
t:t a:eɪ|b:b le:əl
t:t e:ɛ n:n
th:θ a:æ n:ŋ k:k
th:ð a:æ t:t
th:ð eir:ɛɹ
th:ð ey:eɪ
th:θ i:ɪ ng:ŋ
th:θ i:ɪ n:ŋ k:k
th:ð i:ɪ s:s
thr:θɹ ee:i
t:t o:ə|d:d ay:eɪ
t:t o:ə|g:ɡ e:ɛ|th:ð er:ɚ
t:t oo:u
t:t oy:ɔɪ
tw:tw e:ɛ l:l v:v e:
tw:tw i:ɪ n:n
t:t wo:u
u:ʌ n:n|d:d er:ɚ
w:w a:ɑ n:n t:t
w:w e:ɛ l:l|c:k o:ə m:m e:
wh:w a:ʌ t:t
wh:w ere:ɛɹ
wh:h o:u
w:w or:ɝ l:l d:d
wr:ɹ i:aɪ t:t e:
y:j e:ɛ|ll:l ow:oʊ
y:j e:ɛ s:s
a:ə|b:b ou:aʊ t:t
a:æ c:k|t:t i:ɪ|v:v i:ə|t:t y:i
a:æ f:f|t:t er:ɚ
a:æ f:f|t:t er:ɚ|n:n oo:u n:n
a:æ f:f|t:t er:ɚ|sch:sk oo:u l:l
a:ə|l:l o:ɔ ng:ŋ
a:æ|n:n i:ə|m:m a:ə l:l
a:æ n:n|s:s w: er:ɚ
ar:ɑɹ m:m
ar:ɑɹ t:t
a:æ sk:sk
b:b a:ə|n:n a:æ|n:n a:ə
b:b ea:i n:n
b:b ear:ɛɹ
b:b ee:i f:f
b:b o:ɑ|d:d y:i
b:b oo:ʊ k:k|m:m ar:ɑɹ k:k
br:bɹ ea:ɛ k:k|f:f a:ə st:st
br:bɹ ow:aʊ n:n
b:b u:ɪ|s:z y:i
c:k a:eɪ k:k e:
c:k all:ɔl
c:k ar:ɑɹ d:d
c:k a:æ|rr:ɹ o:ə t:t
ch:k a:ə|m:m e:i|l:l e:i|o:ə n:n
ch:tʃ i:i
ch:tʃ i:ɪ ck:k|e:ə n:n
ch:tʃ i:aɪ l:l d:d
cl:kl a:æ ss:s
cl:kl o:ɑ ck:k
cl:kl u:ʌ b:b
c:k o:ə m:m|p:p u:ju|t:t er:ɚ
c:k oo:u l:l
c:k or:ɔɹ n:n
c:k ou:ʌ n:n|tr:tɹ y:i
c:k u:ju|c:k u:ʌ m:m|b:b er:ɚ
c:k u:ʌ p:p|c:k a:eɪ k:k e:
c:k u:ju t:t e:
d:d i:ɪ|nn:n er:ɚ
dr:dɹ aw:ɔ
dr:dɹ ea:i m:m
d:d u:ʌ m:m p:p|l:l i:ɪ ng:ŋ
ear:ɪɹ
ear:ɝ|l:l y:i
ea:i t:t
e:ɛ|l:l e:ə|ph:f a:ə n:n t:t
e:ɪ n:ŋ|gl:ɡl i:ɪ sh:ʃ
e:i v:v e:|n:n i:ɪ ng:ŋ
eye:aɪ
f:f a:eɪ c:s e:
f:f i:ɪ f:f|t:t ee:i n:n
f:f i:ɪ sh:ʃ
fl:fl ow:aʊ|er:ɚ
f:f oo:u d:d
f:f or:ɔɹ|t:t y:i
fr:fɹ ee:i
fr:fɹ i:aɪ|d:d ay:eɪ
fr:fɹ ui:u t:t
g:ɡ ar:ɑɹ|d:d e:ə n:n
g:dʒ i:ə|r:ɹ a:æ ffe:f
gr:ɡɹ a:eɪ p:p e:
gr:ɡɹ ow:oʊ
h:h air:ɛɹ
h:h a:æ l: f:f
h:h a:æ n:n d:d
h:h a:æ t:t
h:h ea:ɛ d:d
h:h ear:ɪɹ
h:h er:ɝ
h:h ey:eɪ
h:h i:ɪ m:m
h:h i:ɪ s:z
h:h o:ɑ|bb:b y:i
h:h o:oʊ m:m e:|w:w or:ɝ k:k
h:h o:ɑ t:t
i:ɪ m:m|p:p or:ɔɹ|t:t a:ə n:n t:t
i:ɪ n:n|s:s e:ɛ c:k t:t
i:ɪ n:n|t:t er:ɚ|e:ə st:st|i:ɪ ng:ŋ
j:dʒ ui:u c:s e:
k:k i:aɪ t:t e:
l:l ear:ɝ n:n
l:l e:ɛ g:ɡ
l:l e:ɛ|ss:s o:ə n:n
l:l i:aɪ|o:ə n:n
l:l u:ʌ n:n ch:tʃ
m:m a:æ n:n
m:m a:æ n:n|t:t i:ɪ s:s
m:m a:æ th:θ s:s
m:m ea:i t:t
m:m o:ʌ n:n|d:d ay:eɪ
m:m o:ʌ n:ŋ|k:k ey:i
m:m ou:aʊ th:θ
m:m o:u v:v e:
m:m u:ʌ ch:tʃ
m:m u:ju|s:z i:ɪ c:k
n:n ee:i d:d
n:n oo:u|d:d le:əl s:z
n:n o:oʊ s:z e:
o:ə ':|cl:kl o:ɑ ck:k
o:oʊ l:l d:d
o:ɔ s:s|tr:tɹ i:ɪ ch:tʃ
p:p a:æ n:n|d:d a:ə
p:p ar:ɑɹ t:t
p:p a:æ st:st
p:p i:i|a:æ|n:n o:oʊ
pl:pl a:æ n:n t:t
qu:kw e:ɛ s:s|t:tʃ i: o:ə n:n
r:ɹ i:aɪ c:s e:
r:ɹ o:oʊ|b:b o:ɑ t:t
r:ɹ o:ɑ ck:k
s:s a:æ|l:l a:ə d:d
s:s a:æ n:n d:|w:w i:ɪ ch:tʃ
s:s a:æ|t:t ur:ɚ|d:d ay:eɪ
sc:s i:aɪ|e:ə n:n c:s e:
sh:ʃ oe:u
sh:ʃ or:ɔɹ t:t
sk:sk a:eɪ t:t e:
sk:sk i:i
sm:sm all:ɔl
sm:sm e:ɛ ll:l
sn:sn ow:oʊ|m:m a:æ n:n
s:s o:ʌ m:m e:|th:θ i:ɪ ng:ŋ
s:s oo:u n:n
st:st i:ɪ ck:k
st:st i:ɪ ll:l
st:st o:oʊ n:n e:
str:stɹ aw:ɔ|b:b e:ɛ|rr:ɹ y:i
str:stɹ o:ɔ ng:ŋ
st:st u:ʌ|d:d y:i
s:s u:ʌ b:b|j:dʒ e:ɛ c:k t:t
s:s u:ʌ n:n|d:d ay:eɪ
s:s u:u|sh:ʃ i:i
t:t ai:aɪ
t:t all:ɔl
t:t ea:i
t:t ea:i ch:tʃ
t:t ea:i m:m
t:t e:ɛ ll:l
th:ð e:ɛ m:m
th:ð e:ɛ n:n
th:ð e:i s:z e:
th:θ ir:ɝ|t:t y:i
th:θ ur:ɝ s:z|d:d ay:eɪ
t:t i:ɪ ck:k
t:t o:ɑ ck:k
t:t i:aɪ|g:ɡ er:ɚ
t:t oe:oʊ
t:t o:ə|m:m a:eɪ|t:t o:oʊ
t:t ou:ʌ ch:tʃ
t:t ue:u s:z|d:d ay:eɪ
ur:ɝ gh:
v:v e:ɛ g:dʒ|e:ə|t:t a:ə|b:b le:əl
v:v e:ɛ|r:ɹ y:i
v:v i:ɪ|s:z i:ɪ t:t
w:w e:ɛ d: n:n e: s:z|d:d ay:eɪ
w:w ee:i k:k
wh:w e:ɛ n:n
wh:w i:ɪ ch:tʃ
wh:w i:aɪ t:t e:
wh:w y:aɪ
w:w or:ɝ d:d
y:j u:ʌ|mm:m y:i
z:z e:i|br:bɹ a:ə
a:æ c:k t:t
a:æ n:ŋ|gr:ɡɹ y:i
b:b a:eɪ k:k e:
b:b ee:i
b:b e:ɛ|tt:t er:ɚ
b:b oy:ɔɪ
br:bɹ u:ʌ sh:ʃ
cl:kl e:ɛ|v:v er:ɚ
c:k oo:ʊ k:k
c:k ou:ɔ gh:f
c:k u:ʌ l:l|t:tʃ ure:ɚ
d:d a:æ n:n|c:s er:ɚ
d:d e:ɪ|s:z i:aɪ g: n:n
d:d i:ɪ g:ɡ
d:d o:ɑ c:k|t:t or:ɚ
d:d o:ɑ t:t
dr:dɹ a:ɑ|m:m a:ə
dr:dɹ e:ɛ ss:s
dr:dɹ e:ɛ ss:s|m:m a:eɪ|k:k er:ɚ
ear:ɝ th:θ
e:ɪ x:ks|c:s i:aɪ|t:t e:ɪ d:d
f:f air:ɛɹ
f:f ar:ɑɹ|m:m er:ɚ
f:f ee:i|l:l i:ɪ ng:ŋ
f:f e:ɛ s:s|t:t i:ə|v:v a:ə l:l
f:f ie:i l:l d:d
f:f ire:aɪɚ|m:m a:ə n:n
g:ɡ i:ɪ f:f t:t
h:h i:ɪ t:t
h:h o:oʊ m:m e:|t:t ow:aʊ n:n
h:h or:ɔɹ n:n
h: our:aʊɚ
h:h u:ju g:dʒ e:
j:dʒ u:ʌ st:st
k:k ee:i|p:p er:ɚ
l:l au:æ gh:f
l:l ea:i f:f
l:l i:aɪ f:f e:
l:l o:ʌ v:v e:|l:l y:i
m:m a:æ|g:dʒ i:ɪ c:k
m:m o:ɑ|d:d e:ə l:l
m:m ore:ɔɹ
m:m ou:aʊ n:n|t:t ai:ə n:n
m:m r:ɪstɚ
n:n e:ɛ x:ks t:t
n:n i:aɪ gh: t:t
n:n o:oʊ t:t e:
n:n ur:ɝ s:s e:
o:ɔ|ff:f i:ə|c:s er:ɚ
o:ɔ f:f t:|e:ə n:n
o:ɑ|p:p e:ə|r:ɹ a:ə
ow:aʊ l:l
p:p ai:eɪ n:n|t:t er:ɚ
p:p a:eɪ|p:p er:ɚ
p:p ar:ɑɹ|t:t y:i
p:p o:ə|l:l i:i c:s e:
p:p o:oʊ st:st|m:m a:ə n:n
p:p u:ʌ|zz:z le:əl
r:ɹ ai:eɪ n:n|dr:dɹ o:ɑ p:p
r:ɹ o:oʊ b:b e:
r:ɹ oo:u t:t
s:s a:æ d:d
s:s a:eɪ f:f e:
s:s a:eɪ m:m e:
sc:sk are:ɛɹ d:d
sc:sk ar:ɑɹ f:f
sc:s i:aɪ|e:ə n:n|t:t i:ɪ st:st
s:s ee:i d:d
sh:ʃ i:aɪ n:n e:
sh:ʃ ir:ɝ t:t
sh:ʃ or:ɔɹ t:t s:s
sh:ʃ ou:ʊ l: d:d
sh:ʃ ou:aʊ t:t
sk:sk ir:ɝ t:t
sl:sl ee:i p:p
sl:sl ow:oʊ|l:l y:i
s:s ou:aʊ n:n d:d
sp:sp e:ɛ|c:ʃ ia:ə l:l
st:st a:eɪ|t:ʃ io:ə n:n
st:st e:ɛ m:m
str:stɹ ee:i t:t
st:st u:u|d:d e:ə n:n t:t
s:s u:ʌ n:n|fl:fl ow:aʊ|er:ɚ
sw:sw ea:ɛ|t:t er:ɚ
t:ti
t:t a:æ|l:l e:ə n:n t:t
t:t a:æ x:ks|i:i
th:θ i:ɪ n:n
tr:tɹ i:ɪ p:p
tr:tɹ ou:aʊ|s:z er:ɚ s:z
tr:tɹ ue:u
u:ʌ n:ŋ|c:k le:əl
u:ju|n:n i:ə|f:f or:ɔɹ m:m
u:ju s:z e:
v:v o:oʊ t:t e:
wh:w a:eɪ l:l e:
w:w i:ɪ ll:l
w:w i:ɪ n:n
w:w or:ɝ|k:k er:ɚ
w:w orr:ɝ|ie:i d:d
wr:ɹ i:aɪ|t:t er:ɚ
wr:ɹ o:ɔ ng:ŋ
a:ə|fr:fɹ ai:eɪ d:d
a:ɔ l:l|w:w ay:eɪ s:z
b:b a:æ d:d
b:b ar:ɑɹ
b:b e:ɪ|f:f ore:ɔɹ
b:b e:ɪ|g:ɡ i:ɪ|nn:n i:ɪ ng:ŋ
b:b e:ɛ ll:l
b:b i:ɪ s:s|c:k ui:ɪ t:t
b:b oa:oʊ t:t
b:b o:oʊ th:θ
b:b o:ɑ|tt:t le:əl
br:bɹ ea:ɛ d:d
br:bɹ i:aɪ gh: t:t
b:b uy:aɪ
c:k a:æ n:n|d:d le:əl
c:k a:æ n:n|d:d y:i
c:s e:ɛ|l:l e:ə|br:bɹ a:eɪ t:t e:
c:s e:ɛ|l:l e:ə|br:bɹ a:eɪ|t:ʃ io:ə n:n
ch:tʃ a:eɪ n:n g:dʒ e:
ch:tʃ i:ɪ p:p s:s
ch:tʃ o:ɑ c:k|o: l:l a:ə t:t e:
ch:tʃ oo:u s:z e:
ch:k r:ɹ i:ɪ s:s t:|m:m a:ə s:s
cl:kl a:æ ss:s|r:ɹ oo:u m:m
c:k o:oʊ|l:l a:ə
c:k o:ə m:m|pl:pl e:i t:t e:
d:d a:eɪ n:n|g:dʒ er:ɚ
dr:dɹ i:ɪ n:ŋ k:k
dr:dɹ i:aɪ v:v e:
ea:i ch:tʃ
e:ɪ|n:n ou:ʌ gh:f
er:ɝ
e:ɛ x:ks|er:ɚ|c:s i:aɪ s:z e:
f:f ew:ju
fl:fl a:æ t:t
fr:fɹ ie:ɛ n:n d:d|sh:ʃ i:ɪ p:p
fr:fɹ ie:aɪ s:z
f:f u:ʌ|nn:n y:i
f:f u:ju|t:tʃ ure:ɚ
gl:ɡl a:æ ss:s
g:ɡ oa:oʊ l:l
gr:ɡɹ ou:u p:p
h:h ea:ɛ l:l|th:θ i:ə|l:l y:i
h:h ea:ɛ l:l|th:θ y:i
h:h ea:ɛ|v:v y:i
h:h u:ʌ n:n|dr:dɹ e:ə d:d
h:h u:ɝ|rr:ɹ y:i
i:ɪ n:n|t:t o:u
k:k ey:i
l:l a:æ n:n d:d
l:l a:eɪ t:t e:
l:l e:ɛ|tt:t er:ɚ
m:m a:æ tch:tʃ
m:m e:ɛ|d:d i:ə|c:s i:ə n:n e:
m:m e:ɛ|rr:ɹ y:i
m:m e:ɛ|t:t a:ə l:l
m:m e:i|tr:tɚ e:
m:m oo:u n:n
m:m oo:u n:n|c:k a:eɪ k:k e:
m:m u:ju|s:z i:ɪ|c:k a:ə l:l
n:n ew:u s:z|p:p a:eɪ|p:p er:ɚ
n:n o:oʊ|v:v e:ɛ m:m|b:b er:ɚ
n:n u:ʌ t:t
oa:oʊ t:t s:s
o:ɑ c:k|t:t o:oʊ|b:b er:ɚ
o:ɔ ff:f
oi:ɔɪ l:l
o:oʊ|p:p e:ə n:n|l:l y:i
o:oʊ|v:v er:ɚ
p:p ar:ɛɹ|e:ə n:n t:t
p:p e:ɛ t:t
p:p ie:aɪ
p:p i:ɪ ll:l
pl:pl a:æ n:n
pl:pl a:æ s:s|t:t i:ɪ c:k
pl:pl a:eɪ t:t e:
p:p o:ə|t:t a:eɪ|t:t o:oʊ
pr:pɹ o:ɑ b:b|l:l e:ə m:m
r:ɹ a:æ|bb:b i:ɪ t:t
r:ɹ e:ɛ|c:k or:ɚ d:d
r:ɹ e:i|c:s y:aɪ|c:k le:əl
s:s e:ɛ ll:l
s:s e:ɛ n:n|t:t e:ə n:n c:s e:
s:s e:ɛ p:p|t:t e:ɛ m:m|b:b er:ɚ
s:s e:ɛ t:t
sh:ʃ a:eɪ p:p e:
sh:ʃ o:ɑ p:p
s:s i:ɪ|m:m i:ə|l:l ar:ɚ
sl:sl ee:i|p:p y:i
sl:sl ow:oʊ
sn:sn a:æ ck:k
s:s ou:u p:p
sp:sp a:eɪ c:s e:
st:st o:ʌ|m:m a:ə ch:k
s:ʃ u:ʊ|g:ɡ ar:ɚ
s:s ur:ɝ|v:v ey:eɪ
t:t ea:i|sp:sp oo:u n:n
t:t e:ɛ st:st
th:ð a:æ t:t ': s:s
thr:θɹ ow:oʊ
t:t i:ɪ p:p
t:t o:ɑ p:p
u:ʌ n:n|h:h a:æ pp:p|y:i
u:ju s:s e:|f:f u:ə l:l
w:w a:eɪ st:st e:
wh:w oa:oʊ
y:j our:ɔɹ s:z
z:z oo:u|k:k ee:i|p:p er:ɚ
a:ə d:d|v:v e:ɛ n:n|t:tʃ ure:ɚ
a:ə|g:ɡ o:oʊ
a:ɑ|h:h a:ɑ
air:ɛɹ
a:eɪ n:n|c:ʃ ie:ə n:n t:t
a:ə|n:n o:ʌ|th:ð er:ɚ
b:b ea:i t:t
b:b e:ɪ|c:k o:ʌ m:m e:
br:bɹ ea:eɪ k:k
br:bɹ i:ɪ|t:t i:ɪ sh:ʃ
b:b ui:ɪ l:l|d:d i:ɪ ng:ŋ
c:k a:æ m:m p:p
c:k are:ɛɹ|f:f u:ə l:l|l:l y:i
c:k a:eɪ v:v e:
c:s e:ɛ n:n|tr:tɹ a:ə l:l
ch:tʃ ee:i s:z e:
ch:tʃ oi:ɔɪ c:s e:
cl:kl i:aɪ m:m b:
c:k oi:ɔɪ n:n
c:k ou:ʊ l: d:d
c:k ou:ʌ|s:z i:ə n:n
d:d au:ɔ gh:|t:t er:ɚ
d:d e:ɪ|t:t e:ɛ c:k|t:t i:ɪ v:v e:
d:d i:ɪ|ff:f i:ə|c:k u:ə l:l|t:t y:i
e:ɪ x:ks|p:p e:ɛ n:n|s:s i:ɪ v:v e:
f:f all:ɔl
f:f a:æ n:n|t:t a:ə|s:s y:i
f:f e:ɛ|br:bɹ u:u|a:ɛ|r:ɹ y:i
f:f i:ɪ c:k|t:ʃ io:ə n:n
f:f i:ɪ l:l m:m
fr:fɹ ie:ɛ n:n d:d|l:l y:i
f:f u:ʊ ll:l
g:ɡ ui:ɪ|t:t ar:ɑɹ
h:h a:æ m:m|b:b ur:ɝ|g:ɡ er:ɚ
h:h ear:ɑɹ t:t
h:h e:ɪ|r:ɹ o:oʊ
h:h i:ɪ ll:l
h:h i:ɪ s:s|t:t o:ə|r:ɹ y:i
h:h o:oʊ l:l e:
h:h o:ɑ|l:l i:ə|d:d ay:eɪ
h:h or:ɔɹ s:s e:
h:h or:ɔɹ s:s e:|b:b a:æ ck:k
i:aɪ c:s e:|b:b o:ɑ x:ks
i:aɪ|d:di
i:ɪ t:t s:s
j:dʒ ew:u|e:ə l:l
j:dʒ our:ɝ|n:n ey:i
j:dʒ u:u n:n e:
k:k i:ɪ ll:l
l:l a:æ|dd:d er:ɚ
l:l a:æ m:m p:p
l:l i:aɪ|br:bɹ a:ɛ|r:ɹ i:i|a:ə n:n
l:l u:ʌ n:n ch:tʃ|t:t i:aɪ m:m e:
m:m ar:ɑɹ ch:tʃ
m:m ea:i n:n
m:m e:ɛ|ss:s a:ɪ g:dʒ e:
m:m i:ɪ l:l|l:j io:ə n:n
m:m i:ɪ|rr:ɹ or:ɚ
m:m o:oʊ st:st
m:m y:ɪ s:s|t:t er:ɚ|y:i
n:n a:eɪ|t:ʃ io:ə n:n
n:n a:eɪ|t:tʃ ure:ɚ
n:n or:ɔɹ th:θ
p:p ai:eɪ n:n|t:t i:ɪ ng:ŋ
p:p air:ɛɹ
p:p ay:eɪ
p:p i:ɪ|ll:l ow:oʊ
pl:pl ay:eɪ|f:f u:ə l:l
pl:pl ay:eɪ|gr:ɡɹ ou:aʊ n:n d:d
p:p o:oʊ|e:ə m:m
p:p o:ɑ t:t
pr:pɹ i:ɪ|s:z o:ə n:n
pr:pɹ o:ə|t:t e:ɛ c:k t:t
p:p u:ʊ ll:l
qu:kw i:ɪ ck:k|l:l y:i
r:ɹ ea:ɪ|ll:l y:i
r:ɹ i:aɪ d:d e:
r:ɹ i:ɪ|v:v er:ɚ
s:s a:eɪ v:v e:
s:s e:ɛ|c:k o:ə n:n d:d
s:s e:i|cr:kɹ e:ə t:t
sh:ʃ i:aɪ|n:n y:i
s:s i:aɪ d:d e:
s:s i:ɪ l:l k:k
sk:sk i:i|er:ɚ
s:s o:ɑ l:l v:v e:
s:s o:ʌ m:m e:|one:wʌn
sp:sp ee:i d:d
st:st ea:i l:l
st:st ee:i l:l
str:stɹ a:eɪ n:n g:dʒ e:
s:s ur:ɚ|pr:pɹ i:aɪ s:z e:
t:t ea:i|h:h ou:aʊ s:s e:
th:θ ir:ɝ d:d
th:θ ou:aʊ|s:z a:ə n:n d:d
t:t i:aɪ|t:t le:əl
tr:tɹ ai:eɪ|n:n i:ɪ ng:ŋ
u:ju|k:k u:ə|l:l e:eɪ|l:l e:i
v:v oi:ɔɪ c:s e:
v:v o:ɑ|l:l u:ə n:n|t:t eer:ɪɹ
w:w e:ɛ st:st
w:w i:ɪ|nn:n er:ɚ
w:w ou:ʊ l: d:d
y:j e:ɛ s:s|t:t er:ɚ|d:d ay:eɪ
a:eɪ|pr:pɹ i:ə l:l
bl:bl a:æ ck:k|b:b oar:ɔɹ d:d
b:b o:ɑ|tt:t o:ə m:m
br:bɹ i:ɪ dge:dʒ
cl:kl a:æ ng:ŋ
cl:kl o:ɔ th:θ
cr:kɹ ay:eɪ|o:ɑ n:n
c:k u:ʌ l:l|t:tʃ u:ə|r:ɹ a:ə l:l
d:d ar:ɑɹ k:k
d:d e:ɪ|b:b a:eɪ t:t e:
d:d ee:i p:p
d:d e:ɛ|s:z er:ɚ t:t
d:d i:aɪ|n:n o:ə|s:s aur:ɔɹ
dr:dɹ u:ʌ m:m
ea:i|s:z i:ə|l:l y:i
e:ɛ v:v|er:ɚ|y:i|th:θ i:ɪ ng:ŋ
e:ɪ x:ks|pl:pl ore:ɔɹ
f:f a:æ c:k t:t
f:f air:ɛɹ|y:i
f:f a:eɪ|m:m ou:ə s:s
f:f a:æ n:n
f:f ee:i|d:d er:ɚ
f:f e:i|v:v er:ɚ
f:f i:aɪ n:n e:
fl:fl u:u
f:f o:oʊ l:l d:d
gl:ɡl a:æ d:d|l:l y:i
gl:ɡl ue:u
g:ɡ o:oʊ l:l d:d
g:ɡ o:oʊ l:l|d:d e:ə n:n
gr:ɡɹ a:æ ss:s|l:l a:æ n:n d:d
gr:ɡɹ ey:eɪ
h:h ea:ɛ d:d|a:eɪ ch:k e:
h:h ea:ɛ l:l th:θ
i:ɪ n:n|str:stɹ u:ə|m:m e:ə n:n t:t
i:ɪ n:n|t:t er:ɚ|e:ə st:st|e:ɪ d:d
i:ɪ n:n|v:v e:ɛ n:n|t:ʃ io:ə n:n
i:ɪ n:n|v:v e:ɛ n:n|t:t or:ɚ
k:k i:ɪ|l:l o:ɑ|m:m e:i|tr:tɚ e:
l:l a:eɪ k:k e:
l:l i:aɪ n:n e:
l:l u:ʌ ck:k
m:m a:ə|t:t e:ɪ|r:ɹ i:i|a:ə l:l
m:m a:æ|tt:t er:ɚ
m:m i:ɪ|dd:d le:əl
n:n a:æ|t:tʃ u:ə|r:ɹ a:ə l:l
n:n e:ɛ ck:k
o:ə|p:p i:ɪ n:n|io:jə n:n
p:p ee:i l:l
ph:f o:oʊ n:n e:
pl:pl a:æ|t:t eau:oʊ
p:p o:ɑ|ck:k e:ɪ t:t
pr:pɹ e:ɪ|tt:t y:i
r:ɹ ea:i|s:z o:ə n:n
r:ɹ u:ʌ|nn:n y:i
s:s a:eɪ|v:v i:ɪ ng:ŋ
sh:ʃ o:ɑ p:p|k:k ee:i|p:p er:ɚ
sm:sm i:aɪ l:l e:
s:s ore:ɔɹ
sp:sp ea:i k:k
sp:sp e:ɛ n:n d:d
spl:spl a:æ sh:ʃ
squ:skw are:ɛɹ
str:stɹ i:ɪ ng:ŋ
s:s ur:ɚ|pr:pɹ i:aɪ s:z e: d:d
t:t a:eɪ l:l e:
th:ð a:æ n:n
thr:θɹ oa:oʊ t:t
t:t oo:u th:θ
t:t oo:u th:θ|a:eɪ ch:k e:
tr:tɹ a:æ|v:v e:ə|ll:l er:ɚ
tr:tɹ u:u th:θ
v:v iew:ju
v:v i:aɪ|r:ɹ u:ə s:s
w:w a:ɔ|t:t er:ɚ|f:f all:ɔl
wh:w ee:i l:l|ch:tʃ air:ɛɹ
w:w i:aɪ d:d e:
w:w i:ɪ n:n|d:d ow:oʊ
w:w o:ʌ n:n|d:d er:ɚ
y:j ou:ʌ ng:ŋ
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
          syllable.map(([text]) => text).join(''),
          syllable.map(([, sound]) => sound).join(''),
          syllable.map(([, sound]) => sound).filter(Boolean),
        ]];
        return groups.map(([text, sound, sounds]) => {
          const part = { text: word.slice(offset, offset + text.length), sound };
          if (sounds) part.sounds = sounds;
          offset += text.length;
          return part;
        });
      });
    });
  }

  const clip = (sound) => 'sound-' + [...sound].map((char) => char.codePointAt(0).toString(16)).join('-') + '.mp3';
  const pointClip = (sound) => 'point-' + clip(sound);
  const compoundFallbacks = {
    tw: ['t', 'w'],
    'keɪ': ['k', 'eɪ'],
    'θɹ': ['θ', 'ɹ'],
    ks: ['k', 's'],
    sm: ['s', 'm'],
    'ɡl': ['ɡ', 'l'],
    sl: ['s', 'l'],
    'aʊɚ': ['aʊ', 'ɚ'],
    'ɪstɚ': ['ɪ', 's', 't', 'ɚ'],
    'pɹ': ['p', 'ɹ'],
    'jə': ['j', 'ə'],
    skw: ['s', 'k', 'w'],
    spl: ['s', 'p', 'l'],
  };
  const fallbackPointClips = (sound, subSounds) => {
    const list = (subSounds?.length ? subSounds : compoundFallbacks[sound] || [])
      .flatMap((item) => compoundFallbacks[item] || [item]);
    return list.map(pointClip);
  };
  const sequence = (id, mode) => `break-${mode}-${id}.mp3`;
  const isLongPhrase = (english) => english.trim().split(/\s+/).length >= 3;
  globalThis.EcholyPhonics = {
    parts, clip, sequence, isLongPhrase, interval: .76, splitRate: .55, wholeRate: .9,
    pointClip, fallbackPointClips,
  };
})();
