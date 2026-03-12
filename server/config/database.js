import { Sequelize } from 'sequelize'; // ✅ named import { Sequelize }
import dotenv from 'dotenv';

dotenv.config(); // ✅ must call this before using process.env

const sequelize = new Sequelize( // ✅ removed export const — export at bottom
  process.env.DB_NAME || 'chat_db',
  process.env.DB_USER || 'root',
  process.env.DB_PASSWORD || '',
  {
    host: process.env.DB_HOST || 'localhost',
    dialect: 'mysql',
    logging: false,
    pool: {
      max: 5,
      min: 0,
      acquire: 30000,
      idle: 10000
    }
  }
);

// Test connection
const testConnection = async () => {
  try {
    await sequelize.authenticate();
    console.log('✓ Database connected successfully');
  } catch (error) {
    console.error('✗ Database connection error:', error);
  }
};

testConnection();

export default sequelize; 