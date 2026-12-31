import Portal from './portal';
import {hospitalUser} from './hospital-access';

export default async function Home(){
 const user=await hospitalUser();
 return <Portal doctorName={user?.displayName||''}/>;
}
