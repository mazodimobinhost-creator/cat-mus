// Generates src/lib/seedCatalog.json — the bundled starter catalog for common Persian and
// international artists (aliases in both scripts, albums, singles and tracks).
import fs from 'node:fs';
import { P_EXTRA } from './seed-extra.mjs';

// [name, nameFa, genre, [[albumTitle, albumTitleFa, year, type, [[title, titleFa, duration], ...]], ...]]
const P = [
  ['Mohsen Yeganeh', 'محسن یگانه', 'Persian Pop', [
    ['Behet Ghol Midam', 'بهت قول میدم', 2015, 'album', [['Behet Ghol Midam', 'بهت قول میدم', 285], ['Hame Chi Khoobe', 'همه چی خوبه', 240], ['Ye Ghese', 'یه قصه', 215], ['Bazi', 'بازی', 228]]],
  ]],
  ['Googoosh', 'گوگوش', 'Persian Pop', [
    ['Hamseda', 'همصدا', 2016, 'album', [['Hamseda', 'همصدا', 300], ['Man O Mast', 'من و مست', 245], ['Shenasnameh', 'شناسنامه', 260], ['Talagh', 'طلاق', 210]]],
    ['Gole Behesht', 'گل بهشت', 1990, 'album', [['Gole Behesht', 'گل بهشت', 250], ['Pardeh', 'پرده', 232]]],
  ]],
  ['Mohsen Chavoshi', 'محسن چاوشی', 'Persian Pop', [
    ['Parvaz', 'پرواز', 2008, 'album', [['Parvaz', 'پرواز', 262], ['Khoshk Salam', 'خشک سلام', 241], ['To Ke Nisti', 'تو که نیستی', 235]]],
    ['Man Ba To', 'من با تو', 2019, 'album', [['Man Ba To', 'من با تو', 255], ['Delam Tangete', 'دلم تنگته', 247]]],
  ]],
  ['Homayoun Shajarian', 'همایون شجریان', 'Persian Classical', [
    ['Neyestan', 'نیستان', 2015, 'album', [['Neyestan', 'نیستان', 310], ['Sahar', 'سحر', 290], ['Bahar', 'بهار', 275]]],
    ['Yadegari', 'یادگاری', 2020, 'album', [['Yadegari', 'یادگاری', 280], ['Delshodgan', 'دل‌شدگان', 265]]],
  ]],
  ['Mohammad Esfahani', 'محمد اصفهانی', 'Persian Classical', [
    ['Tanhaye Tanha', 'تنهای تنها', 2004, 'album', [['Tanhaye Tanha', 'تنهای تنها', 295], ['Mast', 'مست', 270], ['Baran', 'باران', 255]]],
  ]],
  ['Sirvan Khosravi', 'سیروان خسروی', 'Persian Pop', [
    ['Zendegi Inast', 'زندگی اینه', 2014, 'album', [['Zendegi Inast', 'زندگی اینه', 238], ['Khab', 'خواب', 225], ['Midoonam', 'می‌دونم', 245]]],
    ['Manam', 'منم', 2018, 'album', [['Manam', 'منم', 230], ['Dobare', 'دوباره', 240]]],
  ]],
  ['Benyamin Bahadori', 'بنیامین بهادری', 'Persian Pop', [
    ['Gole Maryam', 'گل مریم', 2009, 'album', [['Gole Maryam', 'گل مریم', 245], ['Adam o Hava', 'آدم و حوا', 238], ['Khatere', 'خاطره', 250]]],
  ]],
  ['Reza Sadeghi', 'رضا صادقی', 'Persian Pop', [
    ['Moohato', 'موهاتو', 2012, 'album', [['Moohato', 'موهاتو', 242], ['Hamin Khobe', 'همین خوبه', 236], ['Yadete', 'یادته', 248]]],
  ]],
  ['Shadmehr Aghili', 'شادمهر عقیلی', 'Persian Pop', [
    ['Dehati', 'دهاتی', 2006, 'album', [['Dehati', 'دهاتی', 255], ['Mage Mishe', 'مگه میشه', 240], ['To Rooie', 'تو رویا', 260]]],
  ]],
  ['Morteza Pashaei', 'مرتضی پاشایی', 'Persian Pop', [
    ['Gole Bahar', 'گل بهار', 2013, 'album', [['Gole Bahar', 'گل بهار', 245], ['Hamide', 'حمیده', 238], ['Yadete', 'یادته', 250]]],
  ]],
  ['Alireza Ghorbani', 'علیرضا قربانی', 'Persian Classical', [
    ['Rooz o Shab', 'روز و شب', 2017, 'album', [['Rooz o Shab', 'روز و شب', 320], ['Del', 'دل', 285], ['Safar', 'سفر', 300]]],
  ]],
  ['Ebi', 'ابی', 'Persian Pop', [
    ['Khabe Sahar', 'خواب سحر', 1989, 'album', [['Khabe Sahar', 'خواب سحر', 258], ['Setare', 'ستاره', 240], ['Yade To', 'یاد تو', 246]]],
  ]],
  ['Dariush', 'داریوش', 'Persian Pop', [
    ['Booie Darya', 'بوی دریا', 1992, 'album', [['Booie Darya', 'بوی دریا', 262], ['Ghatar', 'قطار', 250], ['Ey Iran', 'ای ایران', 270]]],
  ]],
  ['Moein', 'معین', 'Persian Pop', [
    ['Goleh Sangam', 'گل سنگم', 1990, 'album', [['Goleh Sangam', 'گل سنگم', 248], ['Nafas', 'نفس', 236], ['Ghesse', 'قصه', 252]]],
  ]],
  ['Hayedeh', 'هایده', 'Persian Pop', [
    ['Sobh', 'صبح', 1980, 'album', [['Sobh', 'صبح', 250], ['Peyke Sahar', 'پیک سحر', 242], ['Bahar', 'بهار', 238]]],
  ]],
  ['Mahasti', 'مهستی', 'Persian Pop', [
    ['Gole Gandom', 'گل گندم', 1975, 'album', [['Gole Gandom', 'گل گندم', 240], ['Vafadari', 'وفاداری', 232]]],
  ]],
  ['Farhad Mehrad', 'فرهاد مهراد', 'Persian Rock', [
    ['Marde Tanha', 'مرد تنها', 1973, 'album', [['Marde Tanha', 'مرد تنها', 255], ['Koodakaneh', 'کودکانه', 228], ['Vaghtesh Shod', 'وقتشه', 240]]],
  ]],
  ['Shahram Shabpareh', 'شهرام شب‌پره', 'Persian Pop', [
    ['Gharibe', 'غریبه', 1985, 'album', [['Gharibe', 'غریبه', 245], ['Pariya', 'پریا', 238]]],
  ]],
  ['Sasy', 'ساسی', 'Persian Pop', [
    ['Gentleman', 'جنتلمن', 2018, 'album', [['Gentleman', 'جنتلمن', 228], ['Dost Daram', 'دوست دارم', 215], ['Khoobam', 'خوبم', 220]]],
  ]],
  ['Ali Yasini', 'علی یاسینی', 'Persian Pop', [
    ['Zendegim', 'زندگیم', 2019, 'album', [['Zendegim', 'زندگیم', 235], ['Hamishe', 'همیشه', 228]]],
  ]],
  ['Macan Band', 'ماکان بند', 'Persian Pop', [
    ['Deltangi', 'دلتنگی', 2020, 'album', [['Deltangi', 'دلتنگی', 230], ['Yadegari', 'یادگاری', 225], ['Nazanin', 'نازنین', 232]]],
  ]],
  ['Pouya Bayati', 'پویا بیاتی', 'Persian Pop', [
    ['To Boodi', 'تو بودی', 2019, 'album', [['To Boodi', 'تو بودی', 240], ['Eshgh', 'عشق', 232]]],
  ]],
  ['Amirabbas Golab', 'امیرعباس گلاب', 'Persian Pop', [
    ['Delbari', 'دلبری', 2018, 'album', [['Delbari', 'دلبری', 238], ['Cheshmato', 'چشماتو', 230]]],
  ]],
  ['Ali Zand Vakili', 'علی زند وکیلی', 'Persian Pop', [
    ['Dilbar', 'دلبر', 2016, 'album', [['Dilbar', 'دلبر', 242], ['Gham', 'غم', 236]]],
  ]],
  ['Hamid Hiraad', 'حمید هیراد', 'Persian Pop', [
    ['To', 'تو', 2019, 'album', [['To', 'تو', 236], ['Ashk', 'اشک', 228]]],
  ]],
  ['Ragheb', 'راغب', 'Persian Pop', [
    ['Divoone', 'دیوونه', 2015, 'album', [['Divoone', 'دیوونه', 240], ['Yare Man', 'یار من', 232]]],
  ]],
  ['Andy', 'اندی', 'Persian Pop', [
    ['Tasvir', 'تصویر', 1995, 'album', [['Tasvir', 'تصویر', 246], ['Parvane', 'پروانه', 238]]],
  ]],
  ['Arash', 'آرش', 'Persian Pop', [
    ['Boro Boro', 'برو برو', 2005, 'album', [['Boro Boro', 'برو برو', 238], ['Tike Tike Kardi', 'تیکه تیکه کردی', 230], ['Iran Iran', 'ایران ایران', 225]]],
  ]],
  ['Siavash Ghomayshi', 'سیاوش قمیشی', 'Persian Pop', [
    ['Ghatar', 'قطار', 1993, 'album', [['Ghatar', 'قطار', 250], ['Baroon', 'بارون', 242], ['Khatere', 'خاطره', 238]]],
  ]],
  ['Navan', 'نوان', 'Persian Pop', [
    ['Asheghi', 'عاشقی', 2020, 'album', [['Asheghi', 'عاشقی', 232], ['Manam', 'منم', 228]]],
  ]],
  ['Eminem', '', 'Hip-Hop', [
    ['The Eminem Show', '', 2002, 'album', [['Without Me', '', 258], ['Sing for the Moment', '', 284], ['Cleanin Out My Closet', '', 237]]],
    ['Encore', '', 2004, 'album', [['Mockingbird', '', 250], ['Lose Yourself', '', 326], ['Just Lose It', '', 248]]],
  ]],
  ['Taylor Swift', '', 'Pop', [
    ['1989', '', 2014, 'album', [['Blank Space', '', 231], ['Shake It Off', '', 219], ['Style', '', 231]]],
    ['Midnights', '', 2022, 'album', [['Anti-Hero', '', 200], ['Lavender Haze', '', 202]]],
  ]],
  ['The Weeknd', '', 'R&B', [
    ['Starboy', '', 2016, 'album', [['Starboy', '', 230], ['I Feel It Coming', '', 269]]],
    ['After Hours', '', 2020, 'album', [['Blinding Lights', '', 200], ['Save Your Tears', '', 215]]],
  ]],
  ['Adele', '', 'Pop', [
    ['21', '', 2011, 'album', [['Rolling in the Deep', '', 228], ['Someone Like You', '', 285], ['Set Fire to the Rain', '', 242]]],
    ['25', '', 2015, 'album', [['Hello', '', 295], ['When We Were Young', '', 291]]],
  ]],
  ['Coldplay', '', 'Rock', [
    ['A Rush of Blood to the Head', '', 2002, 'album', [['Clocks', '', 307], ['The Scientist', '', 309]]],
    ['Parachutes', '', 2000, 'album', [['Yellow', '', 267], ['Trouble', '', 273]]],
  ]],
  ['Drake', '', 'Hip-Hop', [
    ['Scorpion', '', 2018, 'album', [['Gods Plan', '', 199], ['In My Feelings', '', 218]]],
    ['Views', '', 2016, 'album', [['One Dance', '', 173], ['Hotline Bling', '', 267]]],
  ]],
  ['Rihanna', '', 'R&B', [
    ['Good Girl Gone Bad', '', 2007, 'album', [['Umbrella', '', 276], ["Don't Stop the Music", '', 267]]],
    ['Anti', '', 2016, 'album', [['Work', '', 219], ['Love on the Brain', '', 224]]],
  ]],
  ['Billie Eilish', '', 'Pop', [
    ['When We All Fall Asleep', '', 2019, 'album', [['Bad Guy', '', 194], ['Bury a Friend', '', 193]]],
    ['Happier Than Ever', '', 2021, 'album', [['Happier Than Ever', '', 298], ['Therefore I Am', '', 174]]],
  ]],
  ['Ed Sheeran', '', 'Pop', [
    ['Divide', '', 2017, 'album', [['Shape of You', '', 234], ['Perfect', '', 263], ['Castle on the Hill', '', 261]]],
    ['Multiply', '', 2014, 'album', [['Thinking Out Loud', '', 281], ['Photograph', '', 258]]],
  ]],
  ['Bruno Mars', '', 'Pop', [
    ['24K Magic', '', 2016, 'album', [['24K Magic', '', 226], ["That's What I Like", '', 206]]],
    ['Doo-Wops & Hooligans', '', 2010, 'album', [['Just the Way You Are', '', 220], ['Grenade', '', 222]]],
  ]],
  ['Ariana Grande', '', 'Pop', [
    ['Thank U, Next', '', 2019, 'album', [['Thank U, Next', '', 207], ['7 Rings', '', 179]]],
    ['Sweetener', '', 2018, 'album', [['No Tears Left to Cry', '', 206], ['God Is a Woman', '', 197]]],
  ]],
  ['Kanye West', '', 'Hip-Hop', [
    ['Graduation', '', 2007, 'album', [['Stronger', '', 312], ['Good Life', '', 207]]],
    ['My Beautiful Dark Twisted Fantasy', '', 2010, 'album', [['Runaway', '', 548], ['Power', '', 292]]],
  ]],
  ['Beyoncé', '', 'R&B', [
    ['Lemonade', '', 2016, 'album', [['Formation', '', 206], ['Halo', '', 262]]],
    ['I Am Sasha Fierce', '', 2008, 'album', [['Single Ladies', '', 193], ['If I Were a Boy', '', 250]]],
  ]],
  ['Michael Jackson', '', 'Pop', [
    ['Thriller', '', 1982, 'album', [['Billie Jean', '', 294], ['Beat It', '', 258], ['Thriller', '', 358]]],
    ['Bad', '', 1987, 'album', [['Smooth Criminal', '', 258], ['Bad', '', 247]]],
  ]],
  ['Queen', '', 'Rock', [
    ['A Night at the Opera', '', 1975, 'album', [['Bohemian Rhapsody', '', 355], ['Love of My Life', '', 219]]],
    ['News of the World', '', 1977, 'album', [['We Will Rock You', '', 122], ['We Are the Champions', '', 179]]],
  ]],
  ['The Beatles', '', 'Rock', [
    ['Abbey Road', '', 1969, 'album', [['Come Together', '', 259], ['Something', '', 182]]],
    ['Let It Be', '', 1970, 'album', [['Let It Be', '', 243], ['Across the Universe', '', 228]]],
  ]],
  ['Justin Bieber', '', 'Pop', [
    ['Purpose', '', 2015, 'album', [['Sorry', '', 200], ['Love Yourself', '', 233]]],
    ['Justice', '', 2021, 'album', [['Peaches', '', 198], ['Ghost', '', 153]]],
  ]],
  ['Shakira', '', 'Latin Pop', [
    ['Laundry Service', '', 2001, 'album', [['Whenever, Wherever', '', 196], ['Underneath Your Clothes', '', 224]]],
    ['El Dorado', '', 2017, 'album', [['Chantaje', '', 195], ['Me Enamoré', '', 224]]],
  ]],
  ['Linkin Park', '', 'Rock', [
    ['Hybrid Theory', '', 2000, 'album', [['In the End', '', 216], ['Crawling', '', 209]]],
    ['Meteora', '', 2003, 'album', [['Numb', '', 185], ['Faint', '', 162]]],
  ]],
  ['Imagine Dragons', '', 'Rock', [
    ['Night Visions', '', 2012, 'album', [['Radioactive', '', 226], ['Demons', '', 177]]],
    ['Evolve', '', 2017, 'album', [['Believer', '', 204], ['Thunder', '', 187]]],
  ]],
  ['Dua Lipa', '', 'Pop', [
    ['Future Nostalgia', '', 2020, 'album', [["Don't Start Now", '', 183], ['Levitating', '', 203]]],
    ['Dua Lipa', '', 2017, 'album', [['New Rules', '', 209], ['IDGAF', '', 218]]],
  ]],
  ['Harry Styles', '', 'Pop', [
    ['Harry Styles', '', 2017, 'album', [['Sign of the Times', '', 340], ['Kiwi', '', 171]]],
    ['Fine Line', '', 2019, 'album', [['Watermelon Sugar', '', 174], ['Adore You', '', 207]]],
  ]],
  ['Post Malone', '', 'Hip-Hop', [
    ['Beerbongs & Bentleys', '', 2018, 'album', [['Rockstar', '', 218], ['Better Now', '', 231]]],
    ["Hollywood's Bleeding", '', 2019, 'album', [['Circles', '', 215], ['Sunflower', '', 158]]],
  ]],
  ['Kendrick Lamar', '', 'Hip-Hop', [
    ['DAMN.', '', 2017, 'album', [['Humble', '', 177], ['DNA', '', 185]]],
    ['good kid, m.A.A.d city', '', 2012, 'album', [['Swimming Pools', '', 313], ["Bitch Don't Kill My Vibe", '', 190]]],
  ]],
  ['Sia', '', 'Pop', [
    ['This Is Acting', '', 2016, 'album', [['Cheap Thrills', '', 224], ['Chandelier', '', 216]]],
  ]],
  ['Maroon 5', '', 'Pop', [
    ['V', '', 2014, 'album', [['Sugar', '', 235], ['Animals', '', 231]]],
    ['Overexposed', '', 2012, 'album', [['Payphone', '', 231], ['One More Night', '', 219]]],
  ]],
  ['Selena Gomez', '', 'Pop', [
    ['Revival', '', 2015, 'album', [['Hands to Myself', '', 200], ['Same Old Love', '', 229]]],
    ['Rare', '', 2020, 'album', [['Lose You to Love Me', '', 206], ['Rare', '', 220]]],
  ]],
  ['Travis Scott', '', 'Hip-Hop', [
    ['Astroworld', '', 2018, 'album', [['Sicko Mode', '', 312], ['Butterfly Effect', '', 190]]],
    ['Utopia', '', 2023, 'album', [['FE!N', '', 192], ['My Eyes', '', 251]]],
  ]],
  ['Bad Bunny', '', 'Latin', [
    ['YHLQMDLG', '', 2020, 'album', [['Yo Perreo Sola', '', 174], ['La Santa', '', 206]]],
    ['Un Verano Sin Ti', '', 2022, 'album', [['Tití Me Preguntó', '', 243], ['Me Porto Bonito', '', 178]]],
  ]],
  ['BTS', '', 'K-Pop', [
    ['Love Yourself: Tear', '', 2018, 'album', [['Fake Love', '', 242], ['Singularity', '', 214]]],
    ['Map of the Soul: 7', '', 2020, 'album', [['On', '', 246], ['Black Swan', '', 197]]],
  ]],
  ['BLACKPINK', '', 'K-Pop', [
    ['Born Pink', '', 2022, 'album', [['Shut Down', '', 175], ['Pink Venom', '', 186]]],
    ['Square Up', '', 2018, 'album', [['DDU-DU DDU-DU', '', 209], ['Forever Young', '', 237]]],
  ]],
];

// Well-known Persian names for international artists (so a Persian search finds them too).
const FA_ALIAS = {
  Eminem: 'امینم', 'Taylor Swift': 'تیلور سوئیفت', 'The Weeknd': 'د ویکند', Adele: 'ادل', Coldplay: 'کولدپلی',
  Drake: 'دریک', Rihanna: 'ریحانا', 'Billie Eilish': 'بیلی آیلیش', 'Ed Sheeran': 'اد شیرن', 'Bruno Mars': 'برونو مارس',
  'Ariana Grande': 'آریانا گرانده', 'Kanye West': 'کانیه وست', 'Beyoncé': 'بیانسه', 'Michael Jackson': 'مایکل جکسون',
  Queen: 'کوئین', 'The Beatles': 'بیتلز', 'Justin Bieber': 'جاستین بیبر', Shakira: 'شاکیرا', 'Linkin Park': 'لینکین پارک',
  'Imagine Dragons': 'ایمجین دراگونز', 'Dua Lipa': 'دوآ لیپا', 'Harry Styles': 'هری استایلز', 'Post Malone': 'پست مالون',
  'Kendrick Lamar': 'کندریک لامار', Sia: 'سیا', 'Maroon 5': 'مارون فایو', 'Selena Gomez': 'سلنا گومز',
  'Travis Scott': 'تراویس اسکات', 'Bad Bunny': 'بد بانی', BTS: 'بی‌تی‌اس', BLACKPINK: 'بلک‌پینک',
};

const slug = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const out = { version: 1, artists: [] };
for (const [name, nameFaRaw, genre, albums] of [...P, ...P_EXTRA]) {
  const nameFa = nameFaRaw || FA_ALIAS[name] || '';
  const aid = 'seed:artist:' + slug(name);
  const a = {
    id: aid,
    kind: 'artist',
    name,
    nameFa: nameFa || '',
    aliases: [name, ...(nameFa ? [nameFa] : [])],
    genre,
    artwork: '',
    source: 'seed',
    albums: [],
  };
  albums.forEach(([title, titleFa, year, type, tracks], ai) => {
    const alid = 'seed:album:' + slug(name) + '-' + slug(title) + (ai ? '-' + ai : '');
    const al = {
      id: alid,
      kind: 'album',
      title,
      titleFa: titleFa || '',
      artist: name,
      artistFa: nameFa || '',
      artistId: aid,
      releaseDate: String(year) + '-01-01',
      type: type || 'album',
      artwork: '',
      source: 'seed',
      tracks: [],
    };
    tracks.forEach(([tt, tfa, dur], ti) => {
      al.tracks.push({
        id: 'seed:track:' + slug(name) + '-' + ai + '-' + ti,
        title: tt,
        titleFa: tfa || '',
        duration: dur || 220,
        artist: name,
        artistFa: nameFa || '',
        artistId: aid,
        album: title,
        albumId: alid,
        artwork: '',
        source: 'seed',
      });
    });
    a.albums.push(al);
  });
  out.artists.push(a);
}
fs.mkdirSync('src/lib', { recursive: true });
fs.writeFileSync('src/lib/seedCatalog.js', '// Generated by scripts/gen-seed-catalog.mjs — bundled starter catalog (Persian + international artists).\nexport default ' + JSON.stringify(out) + ';\n');
const tr = out.artists.reduce((n, a) => n + a.albums.reduce((m, b) => m + b.tracks.length, 0), 0);
const al = out.artists.reduce((n, a) => n + a.albums.length, 0);
console.log('artists', out.artists.length, 'albums', al, 'tracks', tr, 'bytes', fs.statSync('src/lib/seedCatalog.js').size);
