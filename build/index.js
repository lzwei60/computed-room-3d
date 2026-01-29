// 环境变量处理方法
export function wrapperEnv(envConf) {
    var ret = {};
    for (var _i = 0, _a = Object.keys(envConf); _i < _a.length; _i++) {
        var envName = _a[_i];
        var realName = envConf[envName].replace(/\\n/g, '\n');
        realName =
            realName === 'true' ? true : realName === 'false' ? false : realName;
        if (envName === 'VITE_PORT')
            realName = Number(realName);
        ret[envName] = realName;
        if (typeof realName === 'string') {
            process.env[envName] = realName;
        }
        else if (typeof realName === 'object') {
            process.env[envName] = JSON.stringify(realName);
        }
    }
    return ret;
}
