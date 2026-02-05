const sequelize = require('./config/database');

const testDB = async () => {
  try {
    await sequelize.authenticate();
    console.log('✓ Database connected successfully');
    process.exit(0);
  } catch (error) {
    console.error('✗ Database connection failed:', error.message);
    process.exit(1);
  }
};

testDB();