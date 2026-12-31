import {followUpStaff} from './follow-up';

export default function FollowUpFields({doctorName, selected, onChange}: {
  doctorName: string;
  selected?: string;
  onChange?: (actionable: boolean, assignee: string) => void;
}) {
  const staff = followUpStaff(doctorName);
  function report(event: React.FormEvent<HTMLDivElement>) {
    const assignee = event.currentTarget.querySelector('select')!.value;
    const actionable = event.currentTarget.querySelector('input')!.checked;
    onChange?.(actionable, assignee);
  }
  return <div onChange={report}>
    <label>Assign follow-up to<select name="assignedTo" defaultValue={staff.find(name=>name===selected)||'Unassigned'}>
      <option>Unassigned</option>{staff.map(name=><option key={name}>{name}</option>)}
    </select></label>
    <label><input name="actionable" type="checkbox" style={{width:'auto',marginRight:8}}/>This result needs follow-up</label>
  </div>;
}
