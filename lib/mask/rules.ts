export function field(value:unknown,max:number,name:string){if(typeof value!=='string')throw Error(`${name}不能为空`);const v=value.trim();if(!v||v.length>max||/[\u0000-\u001f\u007f]/.test(v))throw Error(`${name}需为1—${max}个可见字符`);return v;}
export function aliasName(value:unknown){const v=field(value,24,'匿名ID');if(/^(管理员|站长|主持人|系统|admin|system)$/i.test(v))throw Error('请换一个匿名ID');return v;}
export function reviewProjection(row:Record<string,unknown>){return {id:row.id,groupId:row.group_id,status:row.status,createdAt:row.created_at,reviewedAt:row.reviewed_at};}
// Shared by the browser's random button and server-side random applications.
// Keep all pools textual: never append numeric collision suffixes.
const plants = ['薄荷','银杏','白桦','月桂','雪松','松柏','栀子','茉莉','蔷薇','山茶','鸢尾','铃兰','紫藤','青竹','芦苇','苔藓','蕨叶','蒲公英','风信子','迷迭香','薰衣草','百里香','三叶草','金盏花','向日葵','满天星','木槿','海棠','玉兰','杜鹃','莲花','睡莲','紫苏','罗勒','鼠尾草','金合欢','勿忘我','龙胆','桔梗','石楠','红枫','橄榄','柳枝','月见草','绣球','麦穗','雏菊','桂花'];
const animals = ['狐狸','白鹿','渡鸦','猫头鹰','海獭','水豚','飞鼠','雪豹','山雀','知更鸟','夜莺','雨燕','白鹭','苍鹭','丹顶鹤','孔雀','蝴蝶','蜻蜓','萤火虫','蜜蜂','松鼠','刺猬','兔子','小熊猫','浣熊','貂','白鲸','海豚','鲸鱼','海豹','企鹅','信天翁','红隼','游隼','猎鹰','天鹅','锦鲤','金鱼','海马','章鱼','水母','瓢虫','螳螂','斑鸠','啄木鸟','百灵','雪鸮','沙猫'];
const figures = ['李白','杜甫','苏轼','李清照','陶渊明','王维','辛弃疾','白居易','陆游','柳宗元','欧阳修','纳兰性德','曹雪芹','屈原','庄子','孔子','达芬奇','莫奈','梵高','贝多芬','莫扎特','莎士比亚','安徒生','歌德','但丁','泰戈尔','牛顿','伽利略','哥白尼','居里夫人','爱因斯坦','图灵'];
const shortScenes = ['月下','林间','雨后','雾中','追风','踏雪','听雨','听风','寻星','拾光','赏月','漫游'];
const pairs = (left: readonly string[], right: readonly string[]) => left.flatMap(a => right.map(b => a+b)).filter(name => [...name].length>=2 && [...name].length<=5);
// Whole words are kept intact; longer combinations are excluded rather than truncated.
const aliasPools = [
 [...plants, ...animals, ...figures].filter(name => [...name].length>=2 && [...name].length<=5),
 pairs(shortScenes, plants), pairs(shortScenes, animals), pairs(shortScenes, figures), pairs(plants, animals),
];
export function randomAlias() {
 const values = crypto.getRandomValues(new Uint32Array(2));
 const pool = aliasPools[values[0] % aliasPools.length];
 return pool[values[1] % pool.length];
}
