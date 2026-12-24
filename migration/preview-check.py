import json,sys,urllib.request as req,urllib.parse as url
from pathlib import Path
host='http://127.0.0.1:3211'
def gql(query,token='',**variables):
    data=json.dumps(dict(query=query,variables=variables)).encode()
    hdr={'Content-Type':'application/json'}
    if token: hdr['Authorization']='Bearer '+token
    result=json.load(req.urlopen(req.Request(host+'/graphql',data,hdr),timeout=45))
    if result.get('errors'): raise ValueError(result['errors'][0]['message'])
    return result['data']
def read(path,marker):
    address='http://127.0.0.1:3210/docs/'+url.quote(path,safe='/:')
    active = token if sys.argv[1]!='read' else Path(sys.argv[2]).read_text().strip()
    request=req.Request(address,headers={'Cookie':'wikijs_token='+active})
    page=req.urlopen(request,timeout=100).read().decode()
    print(address,len(page),marker in page,flush=True)
    if marker not in page: raise ValueError('Missing document text')
if sys.argv[1]=='read':
    read('학부총학생회:kaist-학부-총학생회-학생회칙','한국과학기술원 과학기술대학')
    read('학부총학생회:2021-제15차-중앙운영위원회/논의록','성원점검')
else:
    login=gql('mutation($p:String!){authentication{login(username:"preview@example.invalid",password:$p,strategy:"local"){jwt responseResult{succeeded message}}}}',p=Path(sys.argv[1]).read_text().strip())['authentication']['login']
    if not login['jwt']: raise ValueError(login['responseResult'])
    token=login['jwt']
    if len(sys.argv)>2 and sys.argv[2]=='prepare':
        for action in ['rebuildTree','render(id:298)','render(id:4259)']:
            print(gql('mutation{pages{'+action+'{responseResult{succeeded message}}}}',token))
        Path(sys.argv[1]).with_name('session').write_text(token)
        sys.exit()
    def save(action,content):
        result=gql('mutation($text:String!){pages{'+action+' title:"이전 편집 테스트", path:"migration-check",locale:"en",content:$text,editor:"markdown",description:"", tags:[], isPublished:true,isPrivate:false){responseResult{succeeded message} page{id}}}}',token,text=content)['pages']
        response=next(iter(result.values()))
        if not response['responseResult']['succeeded']: raise ValueError(response['responseResult'])
        return response['page']['id']
    existing=gql('{pages{list(locale:"en"){id path}}}',token)['pages']['list']
    pid=next((int(p['id']) for p in existing if p['path']=='migration-check'),None)
    if not pid: pid=save('create(','편집 전 확인')
    save('update(id:'+str(pid)+',','편집 후 확인')
    read('migration-check','편집 후 확인')
