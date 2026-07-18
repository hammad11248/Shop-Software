exports.up = (pgm) => {
  pgm.createTable('admin_users', {
    id: 'id',
    username: { type: 'varchar(255)', notNull: true, unique: true },
    password_hash: { type: 'varchar(255)', notNull: true },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('current_timestamp')
    }
  });

  pgm.createTable('sessions', {
    id: 'id',
    admin_id: {
      type: 'integer',
      notNull: true,
      references: 'admin_users',
      onDelete: 'CASCADE'
    },
    session_token: { type: 'varchar(255)', notNull: true, unique: true },
    last_activity_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('current_timestamp')
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('current_timestamp')
    }
  });
};

exports.down = (pgm) => {
  pgm.dropTable('sessions');
  pgm.dropTable('admin_users');
};
