// puffle-hub: arquivo novo. Vínculo 1:1 puffle -> bot (tabela pet_bots, ver migrations/pet_bots.sql).
import BaseModel from '../BaseModel'


export default class PetBots extends BaseModel {

    static init(sequelize, DataTypes) {
        return super.init(
            {
                petId: {
                    type: DataTypes.INTEGER(11),
                    allowNull: false,
                    primaryKey: true
                },
                provider: {
                    type: DataTypes.STRING(20),
                    allowNull: false
                },
                role: {
                    type: DataTypes.STRING(120),
                    allowNull: false
                },
                workdir: {
                    type: DataTypes.STRING(500),
                    allowNull: true,
                    defaultValue: null
                },
                config: {
                    type: DataTypes.JSON,
                    allowNull: true,
                    defaultValue: null,
                    // No MariaDB a coluna JSON é LONGTEXT e volta como string: sempre devolver objeto.
                    get() {
                        const value = this.getDataValue('config')
                        return typeof value === 'string' ? JSON.parse(value) : value
                    }
                },
                isMaestro: {
                    type: DataTypes.BOOLEAN,
                    allowNull: false,
                    defaultValue: false
                },
                displayLabel: {
                    type: DataTypes.STRING(40),
                    allowNull: true,
                    defaultValue: null
                },
                hat: {
                    type: DataTypes.STRING(20),
                    allowNull: true,
                    defaultValue: null
                }
            },
            { sequelize, timestamps: true, tableName: 'pet_bots' }
        )
    }

    static associate({ pets }) {
        this.belongsTo(pets, {
            foreignKey: 'petId',
            onDelete: 'CASCADE'
        })
    }

}
