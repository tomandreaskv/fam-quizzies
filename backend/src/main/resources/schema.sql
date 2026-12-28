-- The JSON body is the whole record as it is saved to file. The other columns are only for searching,
-- so a new field in the file format needs no change here.
create table question (
    seq         bigint generated always as identity,
    id          varchar(64)   primary key,
    type        varchar(20)   not null,
    personal    boolean       not null,
    category    varchar(40)   not null,
    language    varchar(5)    not null,
    audience    varchar(10)   not null,
    difficulty  varchar(10)   not null,
    status      varchar(10)   not null,
    valid_until date,
    dedupe_key  varchar(4000) not null,
    body        clob          not null
);
create index question_search on question (language, category, status);

create table play_history (
    question_id    varchar(64) primary key,
    times_played   int         not null,
    last_played_at timestamp with time zone not null
);

create table quiz (
    seq  bigint generated always as identity,
    id   varchar(64) primary key,
    body clob        not null
);
