import {DEFAULT_SHIFTS,clone} from './core.js';
// 설치 위치: attendance-app/admin/schedule-studio/
// 기존 관리자 세션만 사용합니다. 서비스 역할 키를 넣지 마세요.
export async function connect(){
  let client;
  try{const module=await import('../../public/js/supabase.js');client=module.default;}catch{throw Error('운영 연결은 attendance-app/admin/schedule-studio/에 설치한 뒤 사용하세요. 현재는 브라우저 저장 모드로 사용할 수 있습니다.');}
  const {data:{session},error}=await client.auth.getSession();if(error||!session)throw Error('기존 관리자 페이지에서 먼저 로그인하세요.');
  const admin=await client.rpc('is_active_admin');if(admin.error||admin.data!==true)throw Error('활성 관리자만 연결할 수 있습니다.');
  const checked=async promise=>{const {data,error}=await promise;if(error){if(error.message?.includes('SCHEDULE_STUDIO_CONFLICT'))throw Error('다른 관리자가 먼저 변경했습니다. 백업을 내보낸 뒤 새로고침하여 최신 일정을 확인하세요.');throw Error(error.message);}return data;};
  return {
    async employees(){return checked(client.from('users').select('id,name').eq('status','active').eq('role','employee').order('name'));},
    async places(){const data=await checked(client.from('workplaces').select('id,name').eq('is_active',true).order('name'));return data.map(x=>({...x,id:String(x.id)}));},
    async load(employeeId){const data=await checked(client.rpc('admin_schedule_studio_load',{p_employee_id:employeeId}));return data?.profile?{...data.profile,revision:Number(data.revision)}:{schemaVersion:1,shifts:clone(DEFAULT_SHIFTS),rule:null,days:{},revision:0};},
    async day(employeeId,date){return checked(client.rpc('admin_schedule_studio_day',{p_employee_id:employeeId,p_work_date:date}));},
    async save(employeeId,profile,revision){const data=await checked(client.rpc('admin_schedule_studio_save',{p_employee_id:employeeId,p_expected_revision:revision,p_profile:profile}));return Number(data.revision);}
  };
}
