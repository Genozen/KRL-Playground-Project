const fs=require('fs'),vm=require('vm');
module.exports=function(files){const code=files.map(f=>fs.readFileSync(__dirname+'/../src/'+f,'utf8')).join('\n');
 const ctx={console,Math,setTimeout,setImmediate,Promise,Date,JSON,Map,Set,Array,Object,Number,String,Error};vm.createContext(ctx);vm.runInContext(code+'\n;this.__exp={'+(code.match(/^(?:function|class|const|let) +([A-Za-z_$][\w$]*)/gm)||[]).map(s=>s.split(/\s+/)[1]).join(',')+'}',ctx);return ctx.__exp;};
