import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';
import { User } from './User.js';
import { Group } from './Group.js';

export const Message = sequelize.define('Message', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
    },
    senderId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'Users', key: 'id' },
    },
    // For group messages
    groupId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'groups', key: 'id' },
    },
    // For direct/individual messages
    receiverId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'Users', key: 'id' },
    },
    content: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    type: {
        type: DataTypes.ENUM('group', 'direct'),
        allowNull: false,
    },
    isRead: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
    },
}, {
    tableName: 'messages',
    timestamps: true,
    validate: {
        // Must have either groupId or receiverId, not both
        eitherGroupOrReceiver() {
            if (!this.groupId && !this.receiverId) {
                throw new Error('Message must have either groupId or receiverId');
            }
            if (this.groupId && this.receiverId) {
                throw new Error('Message cannot have both groupId and receiverId');
            }
        }
    }
});

// ─── Associations ─────────────────────────────────────────────────────────────
Message.belongsTo(User, { foreignKey: 'senderId', as: 'sender' });
Message.belongsTo(User, { foreignKey: 'receiverId', as: 'receiver' });
Message.belongsTo(Group, { foreignKey: 'groupId', as: 'group' });