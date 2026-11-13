-- Generated reference DDL; initialize with python -m backend.manage init-db.

CREATE TABLE categories (
	id SERIAL NOT NULL, 
	name VARCHAR(60) NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_category_name CHECK (length(name) BETWEEN 1 AND 60), 
	UNIQUE (name)
);

CREATE TABLE users (
	id SERIAL NOT NULL, 
	email VARCHAR(254) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	role VARCHAR(10) DEFAULT 'user' NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_user_role CHECK (role IN ('user', 'admin')), 
	CONSTRAINT ck_user_email CHECK (length(email) BETWEEN 3 AND 254), 
	UNIQUE (email)
);

CREATE TABLE sessions (
	token_hash VARCHAR(64) NOT NULL, 
	user_id INTEGER NOT NULL, 
	csrf_token VARCHAR(64) NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (token_hash), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_sessions_expires_at ON sessions (expires_at);

CREATE INDEX ix_sessions_user_id ON sessions (user_id);

CREATE TABLE tasks (
	id SERIAL NOT NULL, 
	owner_id INTEGER NOT NULL, 
	category_id INTEGER, 
	title VARCHAR(200) NOT NULL, 
	description TEXT DEFAULT '' NOT NULL, 
	status VARCHAR(20) DEFAULT 'todo' NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_task_title CHECK (length(trim(title)) BETWEEN 1 AND 200), 
	CONSTRAINT ck_task_status CHECK (status IN ('todo', 'in_progress', 'done')), 
	CONSTRAINT ck_task_description CHECK (length(description) <= 4000), 
	FOREIGN KEY(owner_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(category_id) REFERENCES categories (id) ON DELETE RESTRICT
);

CREATE INDEX ix_tasks_category ON tasks (category_id);

CREATE INDEX ix_tasks_owner_created ON tasks (owner_id, created_at);
