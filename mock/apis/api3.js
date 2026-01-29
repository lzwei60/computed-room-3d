import Mock from 'mockjs';
export default [
    {
        url: '/user/userInfo',
        type: 'get',
        response: () => {
            return Mock.mock({
                id: '@id',
                username: '@cname()',
                date: '@date()',
                avatar: "@image('200*200','red','#fff','avatar')",
                description: '@paragraph',
                ip: '@ip()',
                email: '@email()',
                haha: 'hahha'
            });
        }
    }
];
//# sourceMappingURL=api3.js.map