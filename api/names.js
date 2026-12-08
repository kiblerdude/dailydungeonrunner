/*
 * The names in the Hall of Champions: 2 to 16 letters, digits, spaces and . _ - ', with at least one
 * letter, and nothing rude (a name in the Hall is there for good). Two names that differ only in case, spaces or
 * punctuation are the same name (key).
 */
'use strict';

// checked as parts of a name, after undoing look-alike swaps (0 for o, 1 for i, $ for s...) and dropping the rest
var BLOCK = [
  'fuck', 'fuk', 'fck', 'shit', 'cunt', 'bitch', 'whore', 'slut', 'pussy', 'penis', 'vagina', 'twat', 'wank',
  'bollock', 'asshole', 'arsehole', 'nigg', 'nigga', 'tranny', 'retard', 'chink', 'kike', 'wetback', 'raghead',
  'nazi', 'hitler', 'kkk', 'rapist', 'molest', 'paedo', 'pedophile', 'jizz', 'porn'
];
// ones that are rude only as a word of their own (not Hancock, Dickens, Essex, torpedo, grape, raccoon, Janus...)
var WORDS = ['ass', 'arse', 'hoe', 'hoes', 'tit', 'tits', 'fu', 'nig', 'jap', 'gay', 'cock', 'dick', 'fag', 'coon', 'spic',
             'anal', 'anus', 'sex', 'cum', 'rape', 'pedo', 'kill', 'hate', 'boob', 'boobs', 'dyke', 'homo', 'kys', 'bastard'];
var SWAP = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b', '9': 'g' };

function squash(s) {
  return s.toLowerCase().replace(/[01!|3457@$89]/g, function (c) { return SWAP[c]; }).replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1');                             // "fuuuck" is "fuck"
}
// the parts a check looks at, both with repeated letters squashed and without
function rude(name) {
  var whole = squash(name), plain = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (var i = 0; i < BLOCK.length; i++) {
    var b = BLOCK[i].replace(/(.)\1+/g, '$1');
    if (b.length >= 3 && whole.indexOf(b) >= 0 || plain.indexOf(BLOCK[i]) >= 0) return true;   // kkk squashes to k
  }
  var words = name.toLowerCase().split(/[^a-z0-9!|@$]+/).map(function (w) {
    return w.replace(/[01!|3457@$89]/g, function (c) { return SWAP[c]; });
  });
  for (var j = 0; j < words.length; j++) if (WORDS.indexOf(words[j]) >= 0) return true;
  return false;
}

function clean(raw) {
  if (typeof raw !== 'string') return { ok: false, why: 'Type a name.' };
  var name = raw.normalize ? raw.normalize('NFKC') : raw;
  name = name.replace(/\s+/g, ' ').trim();
  if (name.length < 2) return { ok: false, why: 'At least 2 letters.' };
  if (name.length > 16) return { ok: false, why: '16 letters at most.' };
  if (!/^[A-Za-z0-9 ._'-]+$/.test(name)) return { ok: false, why: 'Letters, numbers, spaces and . _ - \' only.' };
  if (!/[A-Za-z]/.test(name)) return { ok: false, why: 'At least one letter.' };
  if (rude(name)) return { ok: false, why: 'Pick another name.' };
  return { ok: true, name: name };
}
function key(name) { return String(name).toLowerCase().replace(/[^a-z0-9]/g, ''); }

// the name an escape is etched under when the player gave none: theirs to claim, with the same run (api/core.js)
var UNKNOWN = 'Unknown Soul';
module.exports = { clean: clean, key: key, rude: rude, UNKNOWN: UNKNOWN };
