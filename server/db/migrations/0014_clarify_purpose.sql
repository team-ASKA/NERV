alter table interview_turns drop constraint if exists interview_turns_purpose_check;
alter table interview_turns add constraint interview_turns_purpose_check check (purpose in ('probe','hint','deeper','return','clarify'));
